import React from 'react';
import { colors, day, num, Panel, params, pct, Stats, Table } from './common';

const WalkForwardPanel = ({ wfa, gate, unavailable }) => (
  <Panel title={wfa ? `Walk-forward · ${wfa.preset}` : 'Walk-forward'} unavailable={!wfa && unavailable}>
    {wfa && (
      <>
        <Stats items={[
          ['Walk-forward efficiency', num(wfa.wfe, 3)],
          ['Out-of-sample trades / expected', `${wfa.oos_trades_total} / ${num(wfa.expected_trades, 1)}`],
          ['Variants tested', wfa.variants_tested],
          ['Candidate parameters (not gated)', params(wfa.candidate_params)],
        ]} />
        {gate && <p style={{ color: colors.muted, fontSize: 12 }}>Trade floors and checks: {gate.detail}</p>}
        <Table
          head={['In sample', 'Out of sample', 'Parameters', 'Sharpe IS / OOS', 'Net return IS / OOS', 'PF OOS', 'Trades IS / OOS', 'Flags']}
          rows={wfa.windows.map(w => [
            `${day(w.is_start)} → ${day(w.is_end)}`, `${day(w.oos_start)} → ${day(w.oos_end)}`, params(w.params),
            `${num(w.is_sharpe)} / ${num(w.oos_sharpe)}`, `${pct(w.is_net_return)} / ${pct(w.oos_net_return)}`,
            w.oos_pf === null ? 'no losses' : num(w.oos_pf), `${w.is_trades} / ${w.oos_trades}`, (w.flags || []).join(', '),
          ])} />
        <div style={{ marginTop: 12 }}>
          <Table head={['Parameter', 'Distinct best values', 'Best per window']}
            rows={Object.entries(wfa.param_stability || {}).map(([name, s]) => [name, s.n_distinct, s.bests.join(', ')])} />
        </div>
      </>
    )}
  </Panel>
);

export default WalkForwardPanel;
