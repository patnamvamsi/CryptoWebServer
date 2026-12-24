import React, { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../api';

export const US_VENUES = ['us_equity', 'us_futures'];
export const isUsVenue = (exchange) => US_VENUES.includes((exchange || '').toLowerCase());

export const VENUE_LABELS = {
  binance: 'BINANCE',
  zerodha: 'ZERODHA (NSE)',
  us_equity: 'US EQUITIES',
  us_futures: 'US FUTURES',
  us_options: 'US OPTIONS',
};
export const venueLabel = (exchange) => VENUE_LABELS[(exchange || '').toLowerCase()] || (exchange || '').toUpperCase();

/**
 * Free-text symbol picker backed by /api/symbols/search (prefix match, most history first).
 * Used for US venues, where 82k symbols do not fit a dropdown.
 */
const SymbolSearch = ({ exchange, value, onChange, name = 'symbol', style, className = 'form-control py-2',
                        placeholder = 'Type a ticker, e.g. AAPL', required = false }) => {
  const [options, setOptions] = useState([]);
  const timer = useRef(null);
  const listId = `symbol-search-${exchange}-${name}`;

  useEffect(() => {
    const q = (value || '').trim();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const res = await apiFetch(`/api/symbols/search?exchange=${encodeURIComponent(exchange)}&q=${encodeURIComponent(q)}&limit=25`);
        const body = await res.json();
        if (body.success) setOptions(body.data || []);
      } catch (err) {
        setOptions([]);
      }
    }, 250);
    return () => clearTimeout(timer.current);
  }, [exchange, value]);

  const fmt = (ts) => (ts ? ts.slice(0, 10) : '?');
  return (
    <>
      <input
        className={className}
        style={style}
        name={name}
        value={value}
        list={listId}
        placeholder={placeholder}
        required={required}
        autoComplete="off"
        onChange={(e) => onChange({ target: { name, value: e.target.value.toUpperCase() } })}
      />
      <datalist id={listId}>
        {options.map((o) => (
          <option key={o.symbol} value={o.symbol}>
            {o.first_ts ? `${fmt(o.first_ts)} to ${fmt(o.last_ts)}` : ''}
          </option>
        ))}
      </datalist>
    </>
  );
};

export default SymbolSearch;
