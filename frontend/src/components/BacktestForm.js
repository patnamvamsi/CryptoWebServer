import React, { useState, useEffect } from 'react';
import { apiFetch } from '../api';
import SymbolSearch, { venueLabel } from './SymbolSearch';
import { FUTURES_CONTRACTS, OPTIONS_DEFAULTS, OPTIONS_STRUCTURES, OPTIONS_UNDERLYINGS } from './validation/ValidationForm';

// The engine backtests these venues (us_futures: signal strategies on 1h/4h/1d bars, micros by default;
// us_options: signal strategies on SPY/QQQ/IWM bars, positions held as options structures).
const BACKTEST_VENUES = ['binance', 'zerodha', 'us_equity', 'us_futures', 'us_options'];
const FUTURES_CAPITAL = 100000;
const FIXED_SYMBOLS = {
  us_futures: FUTURES_CONTRACTS.map(([symbol]) => ({ exchange: 'us_futures', symbol })),
  us_options: OPTIONS_UNDERLYINGS.map(([symbol]) => ({ exchange: 'us_options', symbol })),
};
// The legacy rsi/macd/bollinger engine has no futures or options account: signal strategies that list the venue.
const fitsVenue = (s, venue) => s.engine === 'signal' && (!s.venue_fit || s.venue_fit.includes(venue));

const BacktestForm = ({ onSubmitSuccess }) => {
  const [formData, setFormData] = useState({
    strategy: 'rsi',
    symbol: '',
    exchange: 'binance',
    start_date: '',
    end_date: '',
    timeframe: '15m',
    initial_capital: 10000,
    commission: 0.1,
    name: '',
    notes: ''
  });

  const dataAvailability = {
    binance: {
      minDate: '2024-01-01',
      defaultStart: '2024-11-01',
      defaultEnd: new Date().toISOString().slice(0, 16),
      note: 'Historical data available from 2024 onwards'
    },
    zerodha: {
      minDate: '2025-12-01',
      defaultStart: '2025-12-01T09:15',
      defaultEnd: '2025-12-30T15:30',
      note: 'Limited data: December 2025 only (Market hours: 9:15 AM - 3:30 PM IST)'
    },
    us_equity: {
      minDate: '1992-01-02',
      defaultStart: '2015-01-02T00:00',
      defaultEnd: '2025-12-31T23:59',
      note: 'Regular hours only (9:30 AM - 4:00 PM ET); long only, whole shares. Prices are adjusted for splits and dividends; a split with no recorded corporate action (delisted symbols) is refused'
    },
    us_futures: {
      minDate: '2016-06-01',
      defaultStart: '2016-06-01T00:00',
      defaultEnd: '2026-10-16T23:59',
      note: 'ES/NQ 2016-06 onwards, 1h/4h/1d bars (days are CME trade dates), roll-adjusted. Whole contracts at 1x notional (one MES is ~$30k), per-contract commission and tick slippage, roll costs, T-bill interest. Signal strategies only'
    },
    us_options: {
      minDate: '2014-07-01',
      defaultStart: '2016-01-04T00:00',
      defaultEnd: '2025-12-31T23:59',
      note: 'SPY/QQQ/IWM option prints from 2014-06. The strategy runs on the ETF; each position is held as a defined-risk structure filled at real prints plus a modelled half-spread, $0.68 per contract per side, closed by 15:45 ET on expiry day and rolled, early assignment modelled, T-bill interest. Signal strategies only'
    }
  };

  const strategyDefaults = {
    rsi: { rsi_period: 14, oversold: 30, overbought: 70 },
    macd: { fast_period: 12, slow_period: 26, signal_period: 9 },
    bollinger: { period: 20, devfactor: 2 }
  };

  const [parameters, setParameters] = useState(strategyDefaults.rsi);
  const [plan, setPlan] = useState(OPTIONS_DEFAULTS);
  const [strategyOptions, setStrategyOptions] = useState([
    { id: 'rsi', name: 'RSI Strategy' },
    { id: 'macd', name: 'MACD Strategy' },
    { id: 'bollinger', name: 'Bollinger Bands' }
  ]);

  const [allSymbols, setAllSymbols] = useState([]);
  const [symbols, setSymbols] = useState([]);
  const [availableExchanges, setAvailableExchanges] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [symbolsLoading, setSymbolsLoading] = useState(true);

  useEffect(() => { fetchSymbols(); fetchStrategies(); }, []);

  useEffect(() => {
    if (allSymbols.length > 0) {
      const fixed = FIXED_SYMBOLS[formData.exchange];
      const filtered = fixed || allSymbols.filter(s => s.exchange.toLowerCase() === formData.exchange.toLowerCase());
      setSymbols(filtered);
      if (fixed) {
        const fits = strategyOptions.filter(s => fitsVenue(s, formData.exchange));
        const nextStrategy = fits.find(s => s.id === formData.strategy) || !fits.length ? formData.strategy : fits[0].id;
        if (nextStrategy !== formData.strategy) setParameters(fits[0].parameters || {});
        setFormData(prev => ({
          ...prev,
          strategy: nextStrategy,
          symbol: filtered.find(s => s.symbol === prev.symbol) ? prev.symbol : filtered[0].symbol,
          timeframe: ['1h', '4h', '1d'].includes(prev.timeframe) ? prev.timeframe : '1d',
          initial_capital: Math.max(Number(prev.initial_capital) || 0, FUTURES_CAPITAL),
        }));
      } else if (formData.exchange === 'us_equity') {
        // any catalog symbol may be typed; keep it unless it belongs to another venue
        if (!formData.symbol || allSymbols.find(s => s.symbol === formData.symbol && s.exchange !== 'us_equity')) {
          setFormData(prev => ({ ...prev, symbol: 'SPY' }));
        }
      } else if (filtered.length > 0 && (!formData.symbol || !filtered.find(s => s.symbol === formData.symbol))) {
        setFormData(prev => ({ ...prev, symbol: filtered[0].symbol }));
      }
      const availability = dataAvailability[formData.exchange.toLowerCase()];
      if (availability && (!formData.start_date || !formData.end_date)) {
        setFormData(prev => ({ ...prev, start_date: availability.defaultStart, end_date: availability.defaultEnd }));
      }
    }
  }, [formData.exchange, allSymbols, strategyOptions]);

  const fetchSymbols = async () => {
    try {
      setSymbolsLoading(true);
      const response = await apiFetch('/api/backtest/symbols');
      const data = await response.json();
      if (data.success) {
        setAllSymbols(data.data);
        const listed = [...new Set(data.data.map(s => s.exchange))];
        // options underlyings are fixed (not in the symbol catalog); offered with the US equity data
        if (listed.includes('us_equity')) listed.push('us_options');
        const exchanges = listed.filter(ex => BACKTEST_VENUES.includes(ex));
        setAvailableExchanges(exchanges);
        const defaultExchange = exchanges.includes('binance') ? 'binance' : exchanges[0];
        const filtered = data.data.filter(s => s.exchange.toLowerCase() === defaultExchange.toLowerCase());
        setSymbols(filtered);
        if (filtered.length > 0) {
          setFormData(prev => ({ ...prev, exchange: defaultExchange, symbol: filtered[0].symbol }));
        }
      } else {
        setError('Failed to load symbols');
      }
    } catch (err) {
      setError('Error loading symbols: ' + err.message);
    } finally {
      setSymbolsLoading(false);
    }
  };

  const fetchStrategies = async () => {
    try {
      const response = await apiFetch('/api/backtest/strategies');
      const data = await response.json();
      if (data.success && Array.isArray(data.data) && data.data.length > 0) {
        setStrategyOptions(data.data);
      }
    } catch (err) {
      // Keep hardcoded rsi/macd/bollinger fallback (grid is never offered).
    }
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    if (name === 'strategy') {
      const option = strategyOptions.find(s => s.id === value) || {};
      setParameters(strategyDefaults[value] || option.parameters || {});
      if (option.timeframes && !option.timeframes.includes(formData.timeframe)) {
        setFormData(prev => ({ ...prev, strategy: value, timeframe: option.timeframes[option.timeframes.length - 1] }));
        return;
      }
    }
    if (name === 'exchange') {
      const availability = dataAvailability[value.toLowerCase()];
      if (availability) {
        setFormData(prev => ({ ...prev, [name]: value, start_date: availability.defaultStart, end_date: availability.defaultEnd }));
        return;
      }
    }
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const setRecommendedDates = () => {
    const availability = dataAvailability[formData.exchange.toLowerCase()];
    if (availability) {
      setFormData(prev => ({ ...prev, start_date: availability.defaultStart, end_date: availability.defaultEnd }));
    }
  };

  const handleParameterChange = (e) => {
    const { name, value } = e.target;
    setParameters(prev => ({ ...prev, [name]: parseFloat(value) || value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (new Date(formData.start_date) >= new Date(formData.end_date)) {
        throw new Error('End date must be after start date');
      }
      const optionParams = formData.exchange === 'us_options'
        ? Object.fromEntries(Object.entries(plan).map(([k, v]) => [`opt_${k}`, k === 'structure' ? v : Number(v)]))
        : {};
      const request = { ...formData, commission: formData.commission / 100, parameters: { ...parameters, ...optionParams } };
      const response = await apiFetch('/api/backtest/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request)
      });
      const data = await response.json();
      if (data.success) {
        setFormData({ ...formData, name: '', notes: '' });
        if (onSubmitSuccess) onSubmitSuccess(data.data);
      } else {
        const coverage = data.data && data.data.reason ? ` (${data.data.reason})` : '';
        setError((data.detail || data.error || 'Failed to submit backtest') + coverage);
      }
    } catch (err) {
      setError('Error submitting backtest: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const inputStyle = {
    backgroundColor: '#152232',
    border: '1px solid #2a3a4e',
    color: '#e0e6ed',
    borderRadius: '4px',
    fontSize: '13px',
    colorScheme: 'dark'
  };

  const renderParameterFields = () => {
    switch (formData.strategy) {
      case 'rsi':
        return (
          <>
            <div className="col-md-4">
              <label className="form-label">RSI Period</label>
              <input type="number" className="form-control" style={inputStyle} name="rsi_period"
                value={parameters.rsi_period} onChange={handleParameterChange} min="2" max="100" />
            </div>
            <div className="col-md-4">
              <label className="form-label">Oversold Level</label>
              <input type="number" className="form-control" style={inputStyle} name="oversold"
                value={parameters.oversold} onChange={handleParameterChange} min="0" max="100" />
            </div>
            <div className="col-md-4">
              <label className="form-label">Overbought Level</label>
              <input type="number" className="form-control" style={inputStyle} name="overbought"
                value={parameters.overbought} onChange={handleParameterChange} min="0" max="100" />
            </div>
          </>
        );
      case 'macd':
        return (
          <>
            <div className="col-md-4">
              <label className="form-label">Fast Period</label>
              <input type="number" className="form-control" style={inputStyle} name="fast_period"
                value={parameters.fast_period} onChange={handleParameterChange} min="2" max="50" />
            </div>
            <div className="col-md-4">
              <label className="form-label">Slow Period</label>
              <input type="number" className="form-control" style={inputStyle} name="slow_period"
                value={parameters.slow_period} onChange={handleParameterChange} min="3" max="100" />
            </div>
            <div className="col-md-4">
              <label className="form-label">Signal Period</label>
              <input type="number" className="form-control" style={inputStyle} name="signal_period"
                value={parameters.signal_period} onChange={handleParameterChange} min="2" max="50" />
            </div>
          </>
        );
      case 'bollinger':
        return (
          <>
            <div className="col-md-4">
              <label className="form-label">Period</label>
              <input type="number" className="form-control" style={inputStyle} name="period"
                value={parameters.period} onChange={handleParameterChange} min="2" max="100" />
            </div>
            <div className="col-md-4">
              <label className="form-label">Std Dev</label>
              <input type="number" className="form-control" style={inputStyle} name="devfactor"
                value={parameters.devfactor} onChange={handleParameterChange} min="0.5" max="5" step="0.1" />
            </div>
          </>
        );
      default:
        if (Object.keys(parameters).length === 0) {
          return <p style={{ color: '#7a8ea0', fontSize: '13px' }}>No parameters configured for this strategy</p>;
        }
        return Object.keys(parameters).map(key => (
          <div className="col-md-4" key={key}>
            <label className="form-label">{key}</label>
            <input type="number" className="form-control" style={inputStyle} name={key}
              value={parameters[key]} onChange={handleParameterChange} step="any" />
          </div>
        ));
    }
  };

  return (
    <div style={{ backgroundColor: '#1a2836', border: '1px solid #2a3a4e', borderRadius: '6px', overflow: 'hidden' }}>
      <div style={{ backgroundColor: '#1e2d3d', borderBottom: '1px solid #2a3a4e', padding: '12px 16px' }}>
        <h5 style={{ color: '#e0e6ed', fontSize: '14px', fontWeight: 600, marginBottom: 0 }}>New Backtest</h5>
      </div>
      <div style={{ padding: '20px' }}>
        {error && (
          <div style={{ backgroundColor: 'rgba(246,70,93,0.08)', border: '1px solid rgba(246,70,93,0.2)', borderRadius: '4px', padding: '10px 14px', marginBottom: '16px' }}>
            <p style={{ color: '#f6465d', marginBottom: 0, fontSize: '13px' }}>{error}</p>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {/* Strategy, Exchange, Symbol */}
          <div className="row mb-3">
            <div className="col-md-4">
              <label className="form-label">Strategy</label>
              <select className="form-select" style={inputStyle} name="strategy" value={formData.strategy} onChange={handleInputChange} required>
                {strategyOptions.filter(s => !FIXED_SYMBOLS[formData.exchange] || fitsVenue(s, formData.exchange)).map(s => (
                  <option key={s.id} value={s.id}>{s.name || s.id}</option>
                ))}
              </select>
            </div>
            <div className="col-md-4">
              <label className="form-label">Exchange</label>
              <select className="form-select" style={inputStyle} name="exchange" value={formData.exchange}
                onChange={handleInputChange} required disabled={symbolsLoading}>
                {symbolsLoading ? <option>Loading...</option> : availableExchanges.length === 0 ? <option>None available</option> :
                  availableExchanges.map(ex => <option key={ex} value={ex}>{venueLabel(ex)}</option>)}
              </select>
              <small style={{ color: '#546a7e', fontSize: '11px' }}>Symbols update per exchange</small>
            </div>
            <div className="col-md-4">
              <label className="form-label">Symbol {formData.exchange === 'us_equity' ? '(search)' : `(${symbols.length})`}</label>
              {formData.exchange === 'us_equity' ? (
                <SymbolSearch exchange="us_equity" className="form-control" style={inputStyle} value={formData.symbol}
                              onChange={handleInputChange} required />
              ) : (
              <select className="form-select" style={inputStyle} name="symbol" value={formData.symbol}
                onChange={handleInputChange} required disabled={symbolsLoading || symbols.length === 0}>
                {symbolsLoading ? <option>Loading...</option> : symbols.length === 0 ? <option>No symbols</option> :
                  symbols.map(sym => <option key={`${sym.exchange}-${sym.symbol}`} value={sym.symbol}>{sym.symbol}</option>)}
              </select>
              )}
            </div>
          </div>

          {/* Data Availability */}
          {dataAvailability[formData.exchange.toLowerCase()] && (
            <div style={{
              backgroundColor: 'rgba(91,141,238,0.08)',
              border: '1px solid rgba(91,141,238,0.2)',
              borderRadius: '4px',
              padding: '10px 14px',
              marginBottom: '16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <small style={{ color: '#7a8ea0', fontSize: '12px' }}>
                <strong style={{ color: '#e0e6ed' }}>Data:</strong> {dataAvailability[formData.exchange.toLowerCase()].note}
              </small>
              <button type="button" className="btn btn-sm" style={{
                backgroundColor: '#f0a500', color: '#0f1923', border: 'none', fontSize: '11px', fontWeight: 500
              }} onClick={setRecommendedDates}>
                Recommended Dates
              </button>
            </div>
          )}

          {/* Date Range */}
          <div className="row mb-3">
            <div className="col-md-4">
              <label className="form-label">Start Date</label>
              <input type="datetime-local" className="form-control" style={inputStyle} name="start_date"
                value={formData.start_date} onChange={handleInputChange}
                min={dataAvailability[formData.exchange.toLowerCase()]?.minDate} required />
              <small style={{ color: '#546a7e', fontSize: '11px' }}>
                From: {dataAvailability[formData.exchange.toLowerCase()]?.minDate || 'N/A'}
              </small>
            </div>
            <div className="col-md-4">
              <label className="form-label">End Date</label>
              <input type="datetime-local" className="form-control" style={inputStyle} name="end_date"
                value={formData.end_date} onChange={handleInputChange} min={formData.start_date} required />
            </div>
            <div className="col-md-4">
              <label className="form-label">Timeframe</label>
              <select className="form-select" style={inputStyle} name="timeframe" value={formData.timeframe} onChange={handleInputChange} required>
                {[['1m', '1 Min'], ['5m', '5 Min'], ['15m', '15 Min'], ['30m', '30 Min'], ['1h', '1 Hour'], ['4h', '4 Hours'], ['1d', '1 Day']]
                  .filter(([value]) => {
                    if (FIXED_SYMBOLS[formData.exchange] && !['1h', '4h', '1d'].includes(value)) return false;
                    const option = strategyOptions.find(s => s.id === formData.strategy);
                    return !option || !option.timeframes || option.timeframes.includes(value);
                  })
                  .map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
          </div>

          {formData.exchange === 'us_options' && (
            <div className="row mb-3">
              <div className="col-md-4">
                <label className="form-label">Options structure</label>
                <select className="form-select" style={inputStyle} value={plan.structure} onChange={e => setPlan({ ...plan, structure: e.target.value })}>
                  {OPTIONS_STRUCTURES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              {[['Min DTE', 'dte_min', 2, 120, 1], ['Max DTE', 'dte_max', 2, 120, 1], ['OTM %', 'otm_pct', 0, 20, 0.5],
                ['Width %', 'width_pct', 0.25, 20, 0.25], ['Risk %', 'risk_pct', 0.5, 50, 0.5]].map(([label, name, min, max, step]) => (
                <div className="col-md-2" key={name} style={name === 'risk_pct' ? { marginTop: 8 } : {}}>
                  <label className="form-label">{label}</label>
                  <input type="number" className="form-control" style={inputStyle} required min={min} max={max} step={step}
                         disabled={name === 'width_pct' && plan.structure === 'long_call'}
                         value={plan[name]} onChange={e => setPlan({ ...plan, [name]: e.target.value })} />
                </div>
              ))}
            </div>
          )}

          {/* Capital & Commission */}
          <div className="row mb-3">
            <div className="col-md-6">
              <label className="form-label">Initial Capital</label>
              <input type="number" className="form-control" style={inputStyle} name="initial_capital"
                value={formData.initial_capital} onChange={handleInputChange} min="100" step="100" required />
            </div>
            <div className="col-md-6">
              <label className="form-label">Commission (%)</label>
              <input type="number" className="form-control" style={inputStyle} name="commission"
                value={formData.commission} onChange={handleInputChange} min="0" max="10" step="0.01" required />
            </div>
          </div>

          {/* Strategy Parameters */}
          <div style={{ backgroundColor: '#1e2d3d', border: '1px solid #2a3a4e', borderRadius: '6px', padding: '16px', marginBottom: '16px' }}>
            <h6 style={{ color: '#e0e6ed', fontSize: '13px', fontWeight: 600, marginBottom: '12px' }}>Strategy Parameters</h6>
            <div className="row">
              {renderParameterFields()}
            </div>
          </div>

          {/* Name & Notes */}
          <div className="mb-3">
            <label className="form-label">Name (Optional)</label>
            <input type="text" className="form-control" style={inputStyle} name="name"
              value={formData.name} onChange={handleInputChange} placeholder="e.g., BTC RSI Test" />
          </div>
          <div className="mb-3">
            <label className="form-label">Notes (Optional)</label>
            <textarea className="form-control" style={inputStyle} name="notes"
              value={formData.notes} onChange={handleInputChange} rows="3" placeholder="Add notes..." />
          </div>

          {/* Submit */}
          <div className="text-end">
            <button type="submit" className="btn" style={{
              backgroundColor: '#f0a500', color: '#0f1923', border: 'none', fontWeight: 500, padding: '10px 28px', fontSize: '13px'
            }} disabled={loading || symbolsLoading}>
              {loading ? (
                <><span className="spinner-border spinner-border-sm me-2" role="status"></span>Submitting...</>
              ) : 'Run Backtest'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default BacktestForm;
