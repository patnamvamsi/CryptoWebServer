import React from 'react';
import { money, Panel, pct, Stats, Table } from './common';

const MonteCarloPanel = ({ data, unavailable }) => {
  const shuffle = data && data.shuffle;
  const boot = data && data.bootstrap;
  return (
    <Panel title="Monte Carlo" unavailable={!data && unavailable}>
      {boot && (
        <>
          <Stats items={[
            ['Median final wealth', money(boot.wealth_p50)], ['Probability of profit', pct(boot.prob_profit)],
            ['Starting capital', money(boot.initial)], ['Block length (days) / iterations', `${boot.block_len} / ${boot.n_iter}`],
          ]} />
          <Table head={['Block bootstrap', '5th', '50th', '95th']}
            rows={[
              ['Final wealth', money(boot.wealth_p05), money(boot.wealth_p50), money(boot.wealth_p95)],
              ['Profit', money(boot.pnl_p05), money(boot.pnl_p50), money(boot.pnl_p95)],
            ]} />
        </>
      )}
      {shuffle && (
        <div className="mt-3">
          <Table head={['Shuffled trade order', 'Observed', '50th', '90th', '95th', '99th', 'Worst']}
            rows={[['Max drawdown', pct(shuffle.observed_mdd), pct(shuffle.mdd_p50), pct(shuffle.mdd_p90), pct(shuffle.mdd_p95), pct(shuffle.mdd_p99), pct(shuffle.mdd_max)]]} />
        </div>
      )}
    </Panel>
  );
};

export default MonteCarloPanel;
