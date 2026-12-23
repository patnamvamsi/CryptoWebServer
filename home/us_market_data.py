"""US market data from the shared TimescaleDB (CryptoMarketData's us_* tables; read only).

Venues:
- ``us_equity``  -> us_equity_ohlcv. Regular hours only (09:30-16:00 New York), buckets anchored
  at the open, daily bars labelled with the trade date: the same bars CryptoTAEngine backtests on.
- ``us_futures`` -> us_futures_ohlcv (ES, NQ, GC, SI). Nearly 24h: intraday buckets in UTC,
  daily bars by CME trade date (the session that opens 18:00 New York belongs to the next day).

Equity prices are split-adjusted (us_corporate_actions, anchored at the chart's last bar) and
not dividend-adjusted; futures are as stored. Bars are aggregated in SQL so a daily chart over
years never pulls minute rows into Python.
"""
import re
from datetime import datetime, timedelta, timezone

import psycopg2
from django.conf import settings

US_VENUES = ("us_equity", "us_futures")
TABLES = {"us_equity": "us_equity_ohlcv", "us_futures": "us_futures_ohlcv"}
CATALOG_DATASET = {"us_equity": "equity", "us_futures": "futures_ohlcv"}
FRAME_MINUTES = {"1m": 1, "5m": 5, "15m": 15, "30m": 30, "1h": 60, "4h": 240, "1d": None}
BARS_PER_DAY = {"us_equity": {"1m": 390, "5m": 78, "15m": 26, "30m": 13, "1h": 7, "4h": 2, "1d": 1},
                "us_futures": {"1m": 1380, "5m": 276, "15m": 92, "30m": 46, "1h": 23, "4h": 6, "1d": 1}}
FEATURED_LIMIT = 300
_SYMBOL_RE = re.compile(r"^[A-Z0-9._-]{1,20}$")
_RTH = ("lt::time >= TIME '09:30' AND lt::time < TIME '16:00' AND extract(isodow FROM lt) < 6")


def is_us(exchange):
    return (exchange or "").lower() in US_VENUES


def norm_symbol(symbol):
    s = (symbol or "").strip().upper()
    if not _SYMBOL_RE.match(s):
        raise ValueError(f"invalid US symbol: {symbol!r}")
    return s


def connect():
    return psycopg2.connect(host=settings.TIMESCALE_HOST, port=settings.TIMESCALE_PORT,
                            database=settings.TIMESCALE_DB, user=settings.TIMESCALE_USER,
                            password=settings.TIMESCALE_PASSWORD)


# h0d4r1 stock minutes are split-adjusted (through its last bar, 2026-10-23); mito0o852 and live
# bars are raw. Same rule as the TA engine (CryptoTAEngine app/data/us_market.py).
GAP_FILL_SOURCE = "h0d4r1"
GAP_FILL_ADJUSTED_THROUGH = "2026-10-23"


def equity_raw_sql():
    """Regular-hours equity minutes in raw prices, one source per session: sessions with any
    raw row use only raw rows; h0d4r1-only sessions are converted back with the recorded splits."""
    return (
        "WITH m AS (SELECT time, open, high, low, close, volume, source, "
        "(time AT TIME ZONE 'America/New_York') AS lt FROM us_equity_ohlcv "
        "WHERE symbol = %(symbol)s AND time >= %(start)s AND time <= %(end)s), "
        f"r AS (SELECT *, bool_or(source IS DISTINCT FROM '{GAP_FILL_SOURCE}') "
        f"OVER (PARTITION BY lt::date) AS has_raw FROM m WHERE {_RTH}), "
        "k AS (SELECT d, coalesce((SELECT exp(sum(ln(a.ratio))) FROM us_corporate_actions a "
        "WHERE a.symbol = %(symbol)s AND a.action = 'split' AND a.ratio > 0 AND a.ex_date > d "
        f"AND a.ex_date <= DATE '{GAP_FILL_ADJUSTED_THROUGH}'), 1)::float8 AS k "
        "FROM (SELECT DISTINCT lt::date AS d FROM r WHERE NOT has_raw) s) "
        "SELECT r.time, r.lt, r.open * coalesce(k.k, 1) AS open, r.high * coalesce(k.k, 1) AS high, "
        "r.low * coalesce(k.k, 1) AS low, r.close * coalesce(k.k, 1) AS close, "
        "r.volume / coalesce(k.k, 1) AS volume FROM r LEFT JOIN k ON k.d = r.lt::date "
        f"WHERE NOT r.has_raw OR r.source IS DISTINCT FROM '{GAP_FILL_SOURCE}'")


def bars_sql(exchange, timeframe):
    """Bars for %(symbol)s with %(start)s <= time <= %(end)s; returns (bucket_utc, o, h, l, c, v).
    Daily buckets come back as dates. Equities: regular hours, raw prices (see equity_raw_sql)."""
    minutes = FRAME_MINUTES[timeframe]
    table = TABLES[exchange]
    if exchange == "us_equity":
        base, where = equity_raw_sql(), ""
    else:
        base = (f"SELECT time, open, high, low, close, volume, (time AT TIME ZONE 'America/New_York') AS lt "
                f"FROM {table} WHERE symbol = %(symbol)s AND time >= %(start)s AND time <= %(end)s")
        where = ""
    if minutes == 1:
        return f"SELECT time, open, high, low, close, volume FROM ({base}) m {where} ORDER BY time"
    if minutes is None:
        bucket = "lt::date" if exchange == "us_equity" else "(lt + INTERVAL '6 hours')::date"
    elif exchange == "us_equity":
        bucket = (f"(time_bucket(INTERVAL '{minutes} minutes', lt, TIMESTAMP '2000-01-03 09:30:00') "
                  f"AT TIME ZONE 'America/New_York')")
    else:
        bucket = f"time_bucket(INTERVAL '{minutes} minutes', time)"
    return (f"SELECT {bucket} AS bucket, first(open, time), max(high), min(low), "
            f"last(close, time), sum(volume) FROM ({base}) m {where} GROUP BY 1 ORDER BY 1")


def split_adjust(rows, splits, end):
    """Back-adjust (bucket, o, h, l, c, v) rows for splits [(ex_date, ratio)] up to ``end``'s date,
    so a chart has no split cliffs (dividends are not folded in: chart prices stay traded prices)."""
    anchor = end.date() if isinstance(end, datetime) else end
    splits = [(ex, float(r)) for ex, r in splits if r and float(r) > 0 and ex <= anchor]
    if not splits:
        return rows
    out = []
    for row in rows:
        b = row[0]
        d = b.astimezone(timezone.utc).date() if isinstance(b, datetime) and b.tzinfo else \
            (b.date() if isinstance(b, datetime) else b)
        k = 1.0
        for ex, r in splits:
            if d < ex:
                k *= r
        if k == 1.0 or row[1] is None:
            out.append(row)
        else:
            out.append((b, float(row[1]) / k, float(row[2]) / k, float(row[3]) / k, float(row[4]) / k,
                        float(row[5] or 0) * k))
    return out


def _iso(value):
    """UTC ISO-8601 with an explicit offset (browsers read a bare timestamp as local time)."""
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc).isoformat()
    return datetime(value.year, value.month, value.day, tzinfo=timezone.utc).isoformat()   # a trade date


def catalog_range(cursor, exchange, symbol):
    cursor.execute("SELECT first_ts, last_ts, rows FROM us_symbol_catalog WHERE dataset = %s AND symbol = %s",
                   (CATALOG_DATASET[exchange], symbol))
    return cursor.fetchone()


def fetch_ohlcv(exchange, symbol, timeframe, limit=100, start_date=None, end_date=None):
    """List of {timestamp (UTC ISO), open, high, low, close, volume}, oldest first, at most ``limit``
    (the most recent when no start is given). Raises LookupError for an unknown symbol."""
    exchange = exchange.lower()
    sym = norm_symbol(symbol)
    if timeframe not in FRAME_MINUTES:
        raise ValueError(f"unsupported timeframe {timeframe}")
    conn = connect()
    try:
        cur = conn.cursor()
        cur.execute("SET LOCAL statement_timeout = '30s'")
        cur.execute("SET LOCAL jit = off")   # JIT compile time dwarfs these queries over many chunks
        found = catalog_range(cur, exchange, sym)
        if found is None:
            raise LookupError(f"no {exchange} data for {sym}")
        end = end_date or found[1]
        if start_date is None:
            per_day = BARS_PER_DAY[exchange][timeframe]
            start = end - timedelta(days=limit / per_day * 1.6 + 5)
        else:
            start = start_date
        cur.execute(bars_sql(exchange, timeframe), {"symbol": sym, "start": start, "end": end})
        rows = cur.fetchall()
        if exchange == "us_equity" and rows:
            cur.execute("SELECT ex_date, ratio FROM us_corporate_actions WHERE symbol = %s AND action = 'split' "
                        "AND ex_date > %s", (sym, start.date() if isinstance(start, datetime) else start))
            rows = split_adjust(rows, cur.fetchall(), end)
        conn.rollback()
    finally:
        conn.close()
    out = [{"timestamp": _iso(r[0]), "open": float(r[1]), "high": float(r[2]), "low": float(r[3]),
            "close": float(r[4]), "volume": float(r[5] or 0)} for r in rows if r[1] is not None]
    if start_date is None:
        return out[-limit:]
    return out[:limit]


def featured_symbols(cursor):
    """The symbols with the most history per US venue, for dropdowns; anything else via search."""
    out = []
    for exchange, dataset in CATALOG_DATASET.items():
        cursor.execute("SELECT symbol, rows FROM us_symbol_catalog WHERE dataset = %s "
                       "ORDER BY rows DESC, symbol LIMIT %s", (dataset, FEATURED_LIMIT))
        out += [{"exchange": exchange, "symbol": r[0], "base_asset": r[0], "quote_asset": "USD",
                 "active": True, "priority": 0} for r in cursor.fetchall()]
    return out


def search_symbols(exchange, query, limit=25):
    exchange = exchange.lower()
    q = (query or "").strip().upper()
    if not re.match(r"^[A-Z0-9._-]{0,20}$", q):
        raise ValueError("invalid search text")
    conn = connect()
    try:
        cur = conn.cursor()
        cur.execute("SELECT symbol, first_ts, last_ts, rows FROM us_symbol_catalog WHERE dataset = %s "
                    "AND symbol LIKE %s ORDER BY (symbol = %s) DESC, rows DESC, symbol LIMIT %s",
                    (CATALOG_DATASET[exchange], q.replace("_", r"\_") + "%", q, limit))
        rows = cur.fetchall()
    finally:
        conn.close()
    return [{"exchange": exchange, "symbol": r[0], "first_ts": _iso(r[1]) if r[1] else None,
             "last_ts": _iso(r[2]) if r[2] else None, "rows": int(r[3] or 0)} for r in rows]
