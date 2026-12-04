import React from 'react';
import { colors, num, Panel, pct, show, Stats } from './common';

const MultipleTestingPanel = ({ data: m, unavailable }) => (
  <Panel title="Multiple testing" unavailable={!m && unavailable}>
    {m && (
      <>
        <Stats items={[
          ['Trials on this symbol (N)', show(m.N)], ['Trial Sharpes measured', show(m.sharpes_measured)],
          ['Deflated Sharpe probability', num(m.dsr, 4)], ['Daily Sharpe (not annualised)', num(m.sr_hat, 4)],
          ['Days (T)', show(m.T)], ['Degrees-of-freedom ratio', pct(m.dof_ratio)],
          ['Overfitting probability', show(m.pbo)], ['Ledger rows, all symbols', show(m.cross_symbol_trials)],
        ]} />
        {m.detail && <p style={{ color: colors.muted, fontSize: 12 }}>{m.detail}</p>}
        {(m.notes || []).map(n => <div key={n} style={{ color: colors.amber, fontSize: 12 }}>{n}</div>)}
      </>
    )}
  </Panel>
);

export default MultipleTestingPanel;
