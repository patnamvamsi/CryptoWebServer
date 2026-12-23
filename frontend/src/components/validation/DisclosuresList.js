import React from 'react';
import { colors, day, num, Panel, params, pct, show } from './common';

const DisclosuresList = ({ report }) => {
  const sample = report.sample_disclosure;
  const base = report.base_reference;
  const slip = report.slippage_diagnostic;
  return (
    <Panel title="Disclosures">
      <ul style={{ paddingLeft: 18 }}>
        {(report.bias_disclosures || []).map(d => <li key={d}>{d}</li>)}
      </ul>
      {!sample && <div style={{ color: colors.muted }}>Sample disclosure not available.</div>}
      {sample && (
        <div style={{ color: colors.muted, fontSize: 12 }}>
          {sample.full_span_years} years · {sample.gate_series_days} out-of-sample days · {sample.oos_trades} trades · {show(sample.regime_cycles)} regime cycles · missing bars {show(sample.gap_bars)}
          <div>{sample.gate_series_note}</div>
          {(sample.notes || []).map(n => <div key={n} style={{ color: colors.amber }}>{n}</div>)}
        </div>
      )}
      <div style={{ fontSize: 12 }}>Profiles used on this symbol: {show(report.profiles_seen)}</div>
      {base && (
        <div style={{ fontSize: 12 }}>
          Default parameters ({params(base.params)}), {day(base.start)} → {day(base.end)}, not gated: Sharpe {num(base.sharpe)}, max drawdown {pct(base.mdd)}, return {pct(base.total_return)}
        </div>
      )}
      {slip && <div style={{ fontSize: 12 }}>Slippage charged {num(slip.charged_bps, 1)} bps; median opening gap {num(slip.gap_bps_median, 1)} bps (diagnostic only)</div>}
      <div style={{ color: colors.muted, fontSize: 11, marginTop: 8 }}>
        validation {report.validation_id} · code {String(report.code_sha || 'unknown').slice(0, 12)}
      </div>
    </Panel>
  );
};

export default DisclosuresList;
