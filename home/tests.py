from unittest import mock

import requests
from django.contrib.auth.models import User
from django.test import TestCase
from rest_framework.test import APIClient

from home import engine
from home.models import ValidationJob

KEY = 'service-secret-key'
REASON = 'reviewed every gate carefully'
ROUTES = [
    ('post', '/api/validation/run'), ('get', '/api/validation/history'), ('get', '/api/validation/profiles'),
    ('post', '/api/validation/profiles'), ('post', '/api/validation/profiles/p1/promote'),
    ('get', '/api/validation/abc/status'), ('get', '/api/validation/abc'), ('post', '/api/validation/abc/approve'),
    ('get', '/api/ledger'), ('get', '/api/costs/profile'),
]
RUN = {'strategy': 'donchian_breakout', 'symbol': 'btcusdt', 'exchange': 'binance', 'timeframe': '1d',
       'start': '2017-08-17', 'end': '2025-12-31'}


class Reply:
    def __init__(self, status_code, body):
        self.status_code, self._body, self.text = status_code, body, str(body)

    def json(self):
        return self._body


class Base(TestCase):
    def setUp(self):
        engine.clear_cache()
        self.user = User.objects.create_user('operator', password='x')
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def upstream(self, method='post', reply=None, error=None):
        patcher = mock.patch.object(requests, method, side_effect=error, return_value=reply)
        mocked = patcher.start()
        self.addCleanup(patcher.stop)
        return mocked


class ValidationProxyTests(Base):
    def test_at_10_1_routes_need_a_token(self):
        anonymous = APIClient()
        with mock.patch.object(requests, 'get') as get, mock.patch.object(requests, 'post') as post:
            for method, path in ROUTES:
                self.assertEqual(getattr(anonymous, method)(path).status_code, 401, path)
        get.assert_not_called()
        post.assert_not_called()

    def test_at_10_2_actor_is_the_session_user(self):
        post = self.upstream(reply=Reply(200, {'status': 'completed', 'verdict': 'approved'}))
        for path, url in [('/api/validation/abc/approve', 'http://ta.test/validation/abc/approve'),
                          ('/api/validation/profiles/p1/promote', 'http://ta.test/validation/profiles/p1/promote'),
                          ('/api/validation/profiles', 'http://ta.test/validation/profiles'),
                          ('/api/oms/kill', 'http://de.test/oms/kill')]:
            response = self.client.post(path, {'actor': 'someoneelse', 'reason': f'  {REASON} '}, format='json')
            self.assertEqual(response.status_code, 200, path)
            self.assertEqual(post.call_args.args[0], url)
            self.assertEqual(post.call_args.kwargs['json']['actor'], 'operator')

    def test_at_10_3_short_reason_is_refused_without_calling_upstream(self):
        post = self.upstream(reply=Reply(200, {}))
        for path in ('/api/validation/abc/approve', '/api/validation/profiles/p1/promote', '/api/oms/kill'):
            for body in ({'reason': 'short'}, {'reason': '   short      '}, {}, {'reason': 12345678901}):
                self.assertEqual(self.client.post(path, body, format='json').status_code, 422, (path, body))
        self.assertEqual(self.client.post('/api/oms/kill', [1], format='json').status_code, 422)
        post.assert_not_called()

    def test_at_10_4_run_creates_a_job_and_fetches_refresh_it(self):
        self.upstream(reply=Reply(202, {'validation_id': 'abc', 'status': 'queued'}))
        response = self.client.post('/api/validation/run', RUN, format='json')
        self.assertEqual(response.status_code, 202)
        self.assertEqual(response.data['data']['validation_id'], 'abc')
        job = ValidationJob.objects.get(pk='abc')
        self.assertEqual((job.user, job.symbol, job.kind, job.profile_id, job.status),
                         (self.user, 'BTCUSDT', 'full', 'baseline', 'queued'))
        get = self.upstream('get', Reply(200, {'status': 'running', 'stage': 'wfa'}))
        self.client.get('/api/validation/abc/status')
        job.refresh_from_db()
        self.assertEqual((job.status, job.verdict), ('running', None))
        get.return_value = Reply(200, {'status': 'completed', 'verdict': 'rejected'})
        self.client.get('/api/validation/abc')
        job.refresh_from_db()
        self.assertEqual((job.status, job.verdict), ('completed', 'rejected'))

    def test_history_merges_local_rows_and_engine_wins(self):
        for pk in ('known', 'orphan'):
            ValidationJob.objects.create(id=pk, user=self.user, strategy='tsmom', symbol='BTCUSDT',
                                         exchange='binance', timeframe='1d', kind='full', profile_id='baseline')
        item = {'validation_id': 'known', 'status': 'completed', 'verdict': 'needs_review'}
        get = self.upstream('get', Reply(200, {'items': [item], 'total': 1}))
        data = self.client.get('/api/validation/history', {'symbol': 'btcusdt'}).data['data']
        self.assertEqual([i['validation_id'] for i in data['items']], ['known', 'orphan'])
        self.assertEqual((data['total'], data['items'][0]), (2, item))
        self.assertEqual(ValidationJob.objects.get(pk='known').verdict, 'needs_review')
        get.return_value = Reply(200, {'items': [item], 'total': 80})
        self.assertEqual(len(self.client.get('/api/validation/history').data['data']['items']), 1)

    def test_at_10_5_upstream_errors(self):
        conflict = {'detail': {'error': 'duplicate_inflight', 'reason': 'abc', 'validation_id': 'abc'}}
        post = self.upstream(reply=Reply(409, conflict))
        response = self.client.post('/api/validation/run', RUN, format='json')
        self.assertEqual(response.status_code, 409)
        self.assertEqual((response.data['success'], response.data['error'], response.data['detail']),
                         (False, 'duplicate_inflight', 'abc'))
        post.return_value = Reply(500, {'detail': 'boom'})
        response = self.client.post('/api/validation/run', RUN, format='json')
        self.assertEqual((response.status_code, response.data['success']), (502, False))
        for failure in (requests.Timeout('slow'), requests.ConnectionError('down')):
            post.side_effect = failure
            response = self.client.post('/api/validation/run', RUN, format='json')
            self.assertEqual((response.status_code, response.data['error']), (502, 'upstream_unreachable'))
        self.assertEqual(ValidationJob.objects.count(), 0)

    def test_at_10_6_service_key_goes_upstream_only(self):
        get = self.upstream('get', Reply(200, {'N': 3}))
        post = self.upstream(reply=Reply(500, {'detail': 'boom'}))
        responses = [self.client.get('/api/ledger', {'symbol': 'BTCUSDT'}),
                     self.client.get('/api/costs/profile', {'exchange': 'binance'}),
                     self.client.post('/api/validation/run', RUN, format='json')]
        for call in get.call_args_list + post.call_args_list:
            self.assertEqual(call.kwargs['headers'], {'X-API-Key': KEY})
        get.side_effect = requests.ConnectionError(f'refused with {KEY}')
        responses.append(self.client.get('/api/ledger', {'symbol': 'BTCUSDT'}))
        for response in responses:
            self.assertNotIn(KEY, response.content.decode())
            self.assertNotIn(KEY, str(dict(response.items())))

    def test_at_10_7_profiles_is_not_read_as_an_id(self):
        get = self.upstream('get', Reply(200, {'profiles': []}))
        self.assertEqual(self.client.get('/api/validation/profiles').data['data'], {'profiles': []})
        self.assertEqual(get.call_args.args[0], 'http://ta.test/validation/profiles')


class StrategyChoiceTests(Base):
    BODY = {'symbol': 'BTCUSDT', 'start_date': '2024-01-01T00:00:00', 'end_date': '2024-06-01T00:00:00',
            'timeframe': '1d'}

    def submit(self, strategy):
        return self.client.post('/api/backtest/submit', {**self.BODY, 'strategy': strategy}, format='json')

    def test_at_10_8_strategies_come_from_the_engine(self):
        get = self.upstream('get', Reply(200, {'strategies': [{'id': 'rsi'}, {'id': 'donchian_breakout'}]}))
        self.upstream(reply=Reply(200, {'job_id': 'j1', 'status': 'queued'}))
        self.assertEqual(self.submit('donchian_breakout').status_code, 200)
        self.assertEqual(self.submit('nope').status_code, 400)
        self.assertEqual(get.call_count, 1)                      # cached

    def test_unreachable_engine_is_not_an_invalid_strategy(self):
        self.upstream('get', error=requests.ConnectionError('down'))
        post = self.upstream(reply=Reply(200, {}))
        self.assertEqual(self.submit('rsi').status_code, 502)
        post.assert_not_called()


class UsMarketDataTests(Base):
    """US venues: SQL shape, symbol checks, view routing (database mocked)."""

    def test_equity_sql_is_regular_hours_and_open_anchored(self):
        from home import us_market_data as us
        sql = us.bars_sql('us_equity', '1h')
        self.assertIn("TIME '09:30'", sql)
        self.assertIn('2000-01-03 09:30:00', sql)
        self.assertIn('lt::date', us.bars_sql('us_equity', '1d'))
        futures = us.bars_sql('us_futures', '1d')
        self.assertNotIn("TIME '09:30'", futures)
        self.assertIn("INTERVAL '6 hours'", futures)

    def test_equity_sql_keeps_one_source_per_session(self):
        from home import us_market_data as us
        sql = us.bars_sql('us_equity', '1d')
        self.assertIn("PARTITION BY lt::date", sql)
        self.assertIn("us_corporate_actions", sql)
        self.assertIn("DATE '2026-10-23'", sql)
        self.assertNotIn('us_corporate_actions', us.bars_sql('us_futures', '1h'))

    def test_split_adjust_back_adjusts_before_ex_date_up_to_end(self):
        from datetime import date, datetime, timezone
        from home import us_market_data as us
        rows = [(date(2020, 8, 28), 500.0, 504.0, 496.0, 499.0, 10.0),
                (date(2020, 8, 31), 127.0, 131.0, 126.0, 129.0, 50.0)]
        out = us.split_adjust(rows, [(date(2020, 8, 31), 4), (date(2024, 6, 10), 10)], datetime(2020, 9, 1))
        self.assertEqual(out[0][1:], (125.0, 126.0, 124.0, 124.75, 40.0))
        self.assertEqual(out[1], rows[1])
        intraday = [(datetime(2020, 8, 28, 19, 30, tzinfo=timezone.utc), 500.0, 500.0, 500.0, 500.0, 1.0)]
        self.assertEqual(us.split_adjust(intraday, [(date(2020, 8, 31), 4)], date(2020, 8, 31))[0][4], 125.0)

    def test_symbols_are_checked_and_timestamps_carry_utc(self):
        from datetime import date, datetime
        from home import us_market_data as us
        self.assertEqual(us.norm_symbol(' brk.b '), 'BRK.B')
        for bad in ('', 'A;DROP', 'x' * 21):
            with self.assertRaises(ValueError):
                us.norm_symbol(bad)
        self.assertEqual(us._iso(date(2024, 7, 1)), '2024-07-01T00:00:00+00:00')
        self.assertEqual(us._iso(datetime(2024, 7, 1, 13, 30)), '2024-07-01T13:30:00+00:00')

    def test_kline_table_refuses_injection(self):
        from home.historical_data_view import _kline_table
        self.assertEqual(_kline_table('binance', 'BTCUSDT'), 'binance_btcusdt_kline_1m')
        with self.assertRaises(ValueError):
            _kline_table('binance; drop table x', 'BTCUSDT')

    def test_historical_view_routes_us_venues(self):
        bars = [{'timestamp': '2024-07-01T00:00:00+00:00', 'open': 1.0, 'high': 2.0, 'low': 0.5, 'close': 1.5,
                 'volume': 10.0}]
        with mock.patch('home.us_market_data.fetch_ohlcv', return_value=bars) as fetch, \
                mock.patch('home.cache_utils.get_cached_historical_data', return_value=None), \
                mock.patch('home.cache_utils.cache_historical_data'):
            r = self.client.get('/api/historical/data', {'exchange': 'us_equity', 'symbol': 'spy', 'timeframe': '1d'})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data['data']['session'], 'regular hours')
        self.assertEqual(r.data['data']['adjusted'], 'splits')
        self.assertEqual(fetch.call_args[0][:3], ('us_equity', 'spy', '1d'))

    def test_unknown_us_symbol_is_404(self):
        with mock.patch('home.us_market_data.fetch_ohlcv', side_effect=LookupError('no us_equity data for ZZZZ')), \
                mock.patch('home.cache_utils.get_cached_historical_data', return_value=None):
            r = self.client.get('/api/historical/data', {'exchange': 'us_equity', 'symbol': 'ZZZZ'})
        self.assertEqual(r.status_code, 404)

    def test_symbol_search_uses_the_catalog_for_us(self):
        hits = [{'exchange': 'us_equity', 'symbol': 'AAPL', 'first_ts': None, 'last_ts': None, 'rows': 1}]
        with mock.patch('home.us_market_data.search_symbols', return_value=hits) as search:
            r = self.client.get('/api/symbols/search', {'exchange': 'us_equity', 'q': 'AA'})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data['data'], hits)
        search.assert_called_once_with('us_equity', 'AA', 25)
