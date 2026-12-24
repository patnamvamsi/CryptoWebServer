import React, { useEffect, useState } from 'react';
import { buttonStyle, call, colors, ErrorBox, inputStyle, Panel, show, Table } from './common';
import SymbolSearch from '../SymbolSearch';

// Timeframes each venue supports (engine EXCHANGE_TIMEFRAMES); null = whatever the strategy lists.
const VENUE_TIMEFRAMES = { binance: null, zerodha: ['1d'], us_equity: ['1h', '4h', '1d'], us_futures: ['1h', '4h', '1d'], us_options: ['1h', '4h', '1d'] };
const VENUES = [['binance', 'BINANCE'], ['zerodha', 'ZERODHA (NSE)'], ['us_equity', 'US EQUITIES'], ['us_futures', 'US FUTURES'], ['us_options', 'US OPTIONS']];
const DEFAULT_SYMBOL = { us_equity: 'SPY', us_futures: 'MES', us_options: 'SPY' };
// Engine options venue (data/us_options.py): underlyings, structures and the plan defaults.
export const OPTIONS_UNDERLYINGS = [['SPY', 'SPY - S&P 500 ETF'], ['QQQ', 'QQQ - Nasdaq-100 ETF'], ['IWM', 'IWM - Russell 2000 ETF']];
export const OPTIONS_STRUCTURES = [
  ['call_debit_spread', 'Call debit spread (buy near, sell further out)'],
  ['long_call', 'Long call'],
  ['put_credit_spread', 'Put credit spread (sell near, buy further out)'],
];
export const OPTIONS_DEFAULTS = { structure: 'call_debit_spread', dte_min: 20, dte_max: 45, otm_pct: 0, width_pct: 2, risk_pct: 10 };
const OPTIONS_START = '2014-07-01';
// Engine contract specs (data/us_futures.py). Micros are the default: same prices as the minis, 1/10 the size.
export const FUTURES_CONTRACTS = [
  ['MES', 'MES - Micro E-mini S&P 500 ($5 x index)'],
  ['MNQ', 'MNQ - Micro E-mini Nasdaq-100 ($2 x index)'],
  ['ES', 'ES - E-mini S&P 500 ($50 x index)'],
  ['NQ', 'NQ - E-mini Nasdaq-100 ($20 x index)'],
];
const FUTURES_CAPITAL = 100000;

// Windows, grids and iteration counts come from the strategy and the profile, so there are no inputs for them.
const ValidationForm = ({ onSubmitted }) => {
  const [strategies, setStrategies] = useState([]);
  const [symbols, setSymbols] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [settings, setSettings] = useState({});
  const [form, setForm] = useState({ strategy: '', symbol: 'BTCUSDT', exchange: 'binance', timeframe: '1d', start: '2017-08-17', end: '2025-12-31', profile_id: 'baseline', kind: 'full', initial_capital: 10000 });
  const [chosen, setChosen] = useState({});
  const [plan, setPlan] = useState(OPTIONS_DEFAULTS);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const [s, y, p] = await Promise.all([
        call('/api/backtest/strategies'), call('/api/backtest/symbols'), call('/api/validation/profiles'),
      ]);
      if (s.ok) {
        const signal = s.data.filter(item => item.engine === 'signal');
        setStrategies(signal);
        if (signal.length) setForm(f => ({ ...f, strategy: signal[0].id }));
      }
      if (y.ok) setSymbols(y.data);
      if (p.ok) {
        setProfiles(p.data.profiles);
        setSettings(p.data.settings);
      }
      setError([s, y, p].filter(r => !r.ok).map(r => r.error).join('\n') || null);
    })();
  }, []);

  const available = strategies.filter(s => !s.venue_fit || s.venue_fit.includes(form.exchange));
  const strategy = available.find(s => s.id === form.strategy);
  const profile = profiles.find(p => p.id === form.profile_id);
  const own = strategy ? strategy.timeframes : ['1d'];
  const venueFrames = VENUE_TIMEFRAMES[form.exchange];
  const timeframes = venueFrames ? own.filter(t => venueFrames.includes(t)) : own;
  const set = (name, value) => {
    if (name === 'strategy') setChosen({});
    setForm(f => {
      const next = { ...f, [name]: value };
      if (name === 'exchange') {
        if (VENUE_TIMEFRAMES[value]) next.timeframe = '1d';
        const first = symbols.find(s => s.exchange.toLowerCase() === value);
        next.symbol = DEFAULT_SYMBOL[value] || (first ? first.symbol : '');
        if (value === 'us_futures') {
          // one micro contract is ~$30k of notional; data from 2016-06
          next.initial_capital = Math.max(Number(f.initial_capital) || 0, FUTURES_CAPITAL);
          if (f.start < '2016-06-01') next.start = '2016-06-01';
        }
        if (value === 'us_options') {
          // a structure's max loss sizes the trade; option prints from 2014-06
          next.initial_capital = Math.max(Number(f.initial_capital) || 0, FUTURES_CAPITAL);
          if (f.start < OPTIONS_START) next.start = OPTIONS_START;
        }
        const fits = strategies.filter(s => !s.venue_fit || s.venue_fit.includes(value));
        if (!fits.find(s => s.id === f.strategy) && fits.length) next.strategy = fits[0].id;
      }
      return next;
    });
  };

  const submit = async e => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const parameters = Object.fromEntries(Object.entries(chosen).filter(([, v]) => v !== '').map(([k, v]) => [k, Number(v)]));
    const body = { ...form, initial_capital: Number(form.initial_capital) };
    if (form.exchange === 'us_options') {
      body.options = { structure: plan.structure, dte_min: Number(plan.dte_min), dte_max: Number(plan.dte_max),
        otm_pct: Number(plan.otm_pct), width_pct: Number(plan.width_pct), risk_pct: Number(plan.risk_pct) };
    }
    const result = await call('/api/validation/run', { ...body, ...(Object.keys(parameters).length ? { parameters } : {}) });
    setBusy(false);
    if (result.ok) onSubmitted(result.data.validation_id);
    else setError(result.error);
  };

  const field = (label, name, node, width = 4) => (
    <div className={`col-md-${width} mb-3`} key={name}>
      <label className="form-label">{label}</label>
      {node}
    </div>
  );
  const select = (name, options) => (
    <select className="form-select" style={inputStyle} value={form[name]} onChange={e => set(name, e.target.value)}>
      {options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
  );
  const matching = symbols.filter(s => s.exchange.toLowerCase() === form.exchange);

  return (
    <Panel title="New validation">
      <ErrorBox>{error}</ErrorBox>
      <form onSubmit={submit}>
        <div className="row">
          {field('Strategy', 'strategy', select('strategy', available.map(s => [s.id, s.name])))}
          {field('Exchange', 'exchange', select('exchange', VENUES))}
          {field('Symbol', 'symbol', form.exchange === 'us_equity' ? (
            <SymbolSearch exchange="us_equity" name="symbol" className="form-control" style={inputStyle} required
                          value={form.symbol} onChange={e => set('symbol', e.target.value)} />
          ) : form.exchange === 'us_futures' ? select('symbol', FUTURES_CONTRACTS)
            : form.exchange === 'us_options' ? select('symbol', OPTIONS_UNDERLYINGS) : (
            <>
              <input className="form-control" style={inputStyle} list="validation-symbols" required value={form.symbol} onChange={e => set('symbol', e.target.value.toUpperCase())} />
              <datalist id="validation-symbols">{matching.map(s => <option key={s.symbol} value={s.symbol} />)}</datalist>
            </>
          ))}
        </div>
        {form.exchange === 'us_equity' && (
          <p style={{ color: colors.muted, fontSize: 12 }}>
            US equities: regular hours only, long only, whole shares, 1 bp + 5 bps costs, SPY regime labels.
            Prices are adjusted for recorded splits and dividends; a window with a split-like gap that no recorded action explains is refused at preflight.
          </p>
        )}
        {form.exchange === 'us_futures' && (
          <p style={{ color: colors.muted, fontSize: 12 }}>
            US futures: 1h, 4h or daily bars; days are CME trade dates (the session opens 18:00 ET the evening before), roll-adjusted through SPY/QQQ (GET /data/futures-rolls),
            whole contracts at 1x notional, per-contract commission and 1-2 ticks of slippage, one extra round trip per roll carried,
            T-bill interest on the account, liquidation below maintenance margin. Benchmark: the adjusted future held long plus T-bills.
          </p>
        )}
        {form.exchange === 'us_options' && (
          <>
            <p style={{ color: colors.muted, fontSize: 12 }}>
              US options: the strategy runs on the ETF's regular-hours bars and each of its positions is held as one defined-risk structure
              (short positions take the mirror image). Contracts are chosen from the previous session's liquid prints by days to expiry and
              distance from the money; each leg fills at its first print within 15 minutes plus a modelled half-spread (1% of premium, at least
              one cent), $0.68 per contract per side; the costs gate also needs a profit at double the costs. Closed by 15:45 ET on expiry day and rolled while the signal holds; early assignment of
              short legs is modelled; cash earns T-bills. Size: max loss per trade = risk % of equity. Each plan choice counts as a trial.
            </p>
            <div className="row">
              {[['Structure', 'structure', 4], ['Min days to expiry', 'dte_min', 2], ['Max days to expiry', 'dte_max', 2],
                ['Out of the money %', 'otm_pct', 2], ['Spread width %', 'width_pct', 2]].map(([label, name, width]) => field(label, `opt_${name}`,
                name === 'structure' ? (
                  <select className="form-select" style={inputStyle} value={plan.structure} onChange={e => setPlan({ ...plan, structure: e.target.value })}>
                    {OPTIONS_STRUCTURES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                ) : (
                  <input type="number" className="form-control" style={inputStyle} required
                         min={name === 'dte_min' || name === 'dte_max' ? 2 : 0} max={name.startsWith('dte') ? 120 : 20}
                         step={name.startsWith('dte') ? 1 : 0.5} disabled={name === 'width_pct' && plan.structure === 'long_call'}
                         value={plan[name]} onChange={e => setPlan({ ...plan, [name]: e.target.value })} />
                ), width))}
              {field('Risk per trade %', 'opt_risk_pct',
                <input type="number" className="form-control" style={inputStyle} required min="0.5" max="50" step="0.5"
                       value={plan.risk_pct} onChange={e => setPlan({ ...plan, risk_pct: e.target.value })} />, 2)}
            </div>
          </>
        )}
        {strategy && (
          <p style={{ color: colors.muted, fontSize: 12 }}>
            {strategy.rationale}<br />Degrees of freedom: {strategy.dof} · {strategy.book_refs}
          </p>
        )}
        <div className="row">
          {field('Timeframe', 'timeframe', select('timeframe', timeframes.map(t => [t, t])), 3)}
          {field('Start', 'start', <input type="date" className="form-control" style={inputStyle} required value={form.start} onChange={e => set('start', e.target.value)} />, 3)}
          {field('End (inclusive)', 'end', <input type="date" className="form-control" style={inputStyle} required value={form.end} onChange={e => set('end', e.target.value)} />, 3)}
          {field('Profile', 'profile_id', select('profile_id', profiles.map(p => [p.id, `${p.name} (${p.status})`])), 3)}
        </div>
        <div className="row">
          {field('Initial capital ($)', 'initial_capital', <input type="number" min="1" step="1000" className="form-control" style={inputStyle} required value={form.initial_capital} onChange={e => set('initial_capital', e.target.value)} />, 3)}
        </div>
        {strategy && (
          <>
            <div style={{ color: colors.muted, fontSize: 12, marginBottom: 6 }}>
              Parameters for the ungated default-parameter reference run. The walk-forward searches the whole grid.
            </div>
            <div className="row">
              {Object.entries(strategy.param_ranges).filter(([, r]) => r.grid.length > 1).map(([name, range]) => field(
                `${name} (${range.unit})`, name,
                <select className="form-select" style={inputStyle} value={chosen[name] || ''} onChange={e => setChosen({ ...chosen, [name]: e.target.value })}>
                  <option value="">default ({strategy.parameters[name]})</option>
                  {range.grid.map(v => <option key={v} value={v}>{v}</option>)}
                </select>, 3))}
            </div>
          </>
        )}
        {profile && (
          <details style={{ marginBottom: 12 }}>
            <summary style={{ cursor: 'pointer', fontSize: 13 }}>Gate criteria in profile “{profile.name}”</summary>
            <Table head={['Setting', 'Value', 'Class']}
              rows={Object.entries(profile.settings).map(([k, v]) => [k, show(v), settings[k] ? settings[k].class : ''])} />
          </details>
        )}
        <div className="text-end">
          <button type="submit" className="btn" style={buttonStyle()} disabled={busy || !strategy}>{busy ? 'Submitting…' : 'Run validation'}</button>
        </div>
      </form>
    </Panel>
  );
};

export default ValidationForm;
