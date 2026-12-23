import React from 'react';
import { colors, money, num, Panel, pct, Stats, Table } from './common';

const TERMS = [['f_risk', 'Risk per trade', 'risk'], ['half_kelly', 'Half Kelly', 'half_kelly'],
  ['f_dd', 'Drawdown limit', 'drawdown'], ['leverage_cap', 'Leverage cap', 'leverage_cap']];

const SizingPanel = ({ sizing: s, unavailable }) => (
  <Panel title="Position size" unavailable={(!s && unavailable) || (s && s.na_reason)}>
    {s && (
      <>
        <Table head={['Term', 'Fraction of equity', '']}
          rows={TERMS.map(([key, label, binding]) => [label, pct(s[key], 2),
            s.binding === binding ? <strong key="b" style={{ color: colors.amber }}>binding</strong> : ''])} />
        <div className="mt-3">
          <Stats items={[
            ['Position fraction', pct(s.f, 2)], ['Notional / quantity', `${money(s.notional)} / ${num(s.qty, 4)}`],
            ['Kill line (drawdown)', pct(s.kill_line, 2)], ['Worst risk per trade', pct(s.risk_per_trade_worst, 2)],
            ['Trades used', s.n_trades], ['Kelly estimate reliable', s.kelly_reliable ? 'yes' : 'no'],
            ['Flags', (s.flags || []).join(', ') || 'none'],
          ]} />
        </div>
        <p style={{ color: colors.muted, fontSize: 12, marginBottom: 0 }}>Basis: {s.basis}</p>
      </>
    )}
  </Panel>
);

export default SizingPanel;
