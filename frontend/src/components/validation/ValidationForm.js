import React, { useEffect, useState } from 'react';
import { buttonStyle, call, colors, ErrorBox, inputStyle, Panel, show, Table } from './common';
import SymbolSearch from '../SymbolSearch';

// Timeframes each venue supports (engine EXCHANGE_TIMEFRAMES); null = whatever the strategy lists.
const VENUE_TIMEFRAMES = { binance: null, zerodha: ['1d'], us_equity: ['1h', '4h', '1d'] };
const VENUES = [['binance', 'BINANCE'], ['zerodha', 'ZERODHA (NSE)'], ['us_equity', 'US EQUITIES']];
const DEFAULT_SYMBOL = { us_equity: 'SPY' };

// Windows, grids and iteration counts come from the strategy and the profile, so there are no inputs for them.
const ValidationForm = ({ onSubmitted }) => {
  const [strategies, setStrategies] = useState([]);
  const [symbols, setSymbols] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [settings, setSettings] = useState({});
  const [form, setForm] = useState({ strategy: '', symbol: 'BTCUSDT', exchange: 'binance', timeframe: '1d', start: '2017-08-17', end: '2025-12-31', profile_id: 'baseline', kind: 'full' });
  const [chosen, setChosen] = useState({});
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
    const result = await call('/api/validation/run', { ...form, ...(Object.keys(parameters).length ? { parameters } : {}) });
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
          ) : (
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
