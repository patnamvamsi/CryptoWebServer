import React from 'react';
import { apiFetch } from '../../api';

export const colors = {
  text: '#e0e6ed', muted: '#7a8ea0', border: '#2a3a4e', card: '#1a2836', head: '#1e2d3d',
  green: '#0ecb81', amber: '#f0a500', red: '#f6465d',
};

export const inputStyle = {
  backgroundColor: '#152232', border: `1px solid ${colors.border}`, color: colors.text,
  borderRadius: 4, fontSize: 13, colorScheme: 'dark',
};

export const buttonStyle = (color = colors.amber) => ({
  backgroundColor: color, color: '#0f1923', border: 'none', fontWeight: 500, fontSize: 12,
});

export const STATUS_COLOR = { PASS: colors.green, FAIL: colors.red, NA: colors.amber };

// Engine values are fractions; they become percentages only here.
export const pct = (v, digits = 1) => (typeof v === 'number' ? `${(v * 100).toFixed(digits)}%` : '—');
export const num = (v, digits = 2) => (typeof v === 'number' ? v.toFixed(digits) : '—');
export const money = v => (typeof v === 'number' ? Math.round(v).toLocaleString() : '—');
export const day = v => (v ? String(v).slice(0, 10) : '—');
export const show = v => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));
export const params = p => (p ? Object.entries(p).map(([k, v]) => `${k}=${v}`).join(', ') : '—');

export function message(body) {
  if (!body) return 'request failed';
  const detail = body.detail || body.details;
  const text = detail === undefined || detail === null ? '' : typeof detail === 'string' ? detail : JSON.stringify(detail);
  if (!text || text === body.error) return body.error || 'request failed';
  return body.error ? `${body.error}: ${text}` : text;
}

// Always resolves to { ok, status, data, error }.
export async function call(url, body) {
  try {
    const response = await apiFetch(url, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) });
    const json = await response.json();
    return { ok: Boolean(json.success), status: response.status, data: json.data, error: json.success ? null : message(json) };
  } catch (err) {
    return { ok: false, status: 0, data: null, error: err.message };
  }
}

export const Panel = ({ title, children, unavailable, aside }) => (
  <div style={{ backgroundColor: colors.card, border: `1px solid ${colors.border}`, borderRadius: 6, marginBottom: 16 }}>
    <div className="d-flex justify-content-between align-items-center"
      style={{ backgroundColor: colors.head, borderBottom: `1px solid ${colors.border}`, padding: '10px 16px' }}>
      <h6 style={{ color: colors.text, fontSize: 13, fontWeight: 600, margin: 0 }}>{title}</h6>
      {aside}
    </div>
    <div style={{ padding: 16, color: colors.text, fontSize: 13, overflowX: 'auto' }}>
      {unavailable ? <span style={{ color: colors.muted }}>Not available: {unavailable}</span> : children}
    </div>
  </div>
);

export const Stats = ({ items }) => (
  <div className="row">
    {items.map(([label, value]) => (
      <div className="col-6 col-md-3 mb-2" key={label}>
        <div style={{ color: colors.muted, fontSize: 11 }}>{label}</div>
        <div>{value}</div>
      </div>
    ))}
  </div>
);

export const Table = ({ head, rows }) => (
  <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
    <thead>
      <tr>{head.map(h => <th key={h} style={{ color: colors.muted, fontWeight: 500, padding: '4px 8px' }}>{h}</th>)}</tr>
    </thead>
    <tbody>
      {rows.map((row, i) => (
        <tr key={i} style={{ borderTop: `1px solid ${colors.border}` }}>
          {row.map((cell, j) => <td key={j} style={{ padding: '4px 8px' }}>{cell}</td>)}
        </tr>
      ))}
    </tbody>
  </table>
);

export const ErrorBox = ({ children }) => (children ? (
  <div style={{ border: `1px solid ${colors.red}`, color: colors.red, borderRadius: 4, padding: '8px 12px', marginBottom: 12, fontSize: 13, whiteSpace: 'pre-wrap' }}>
    {children}
  </div>
) : null);
