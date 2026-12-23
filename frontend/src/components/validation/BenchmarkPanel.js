import React from 'react';
import { colors, num, Panel, pct, Stats, Table } from './common';

const BenchmarkPanel = ({ benchmark: b, sample, unavailable }) => (
  <Panel title="Benchmark" unavailable={(!b && unavailable) || (b && b.na_reason)}>
    {b && (
      <>
        <Table head={['', 'Total return', 'Sharpe (annualised)', 'Max drawdown']}
          rows={[
            ['Strategy', pct(b.strategy_total_return), num(b.strategy_sharpe_ann), pct(b.strategy_mdd)],
            ['Buy and hold (costs included)', pct(b.bh_total_return), num(b.bh_sharpe_ann), pct(b.bh_mdd)],
          ]} />
        <div className="mt-3">
          <Stats items={[
            ['Beta', num(b.beta)], ['Alpha (annualised) vs beta-matched', pct(b.alpha_ann)],
            ['t-statistic of alpha', num(b.t_alpha)], ['Information ratio', num(b.ir_ann)],
            ['Correlation to Donchian breakout', num(b.corr_to_breakout)],
          ]} />
        </div>
        {sample && (
          <p style={{ color: colors.muted, fontSize: 12, marginBottom: 0 }}>
            {sample.full_span_years} years · {sample.gate_series_bars} gate-series bars · {sample.regime_cycles === null ? 'unknown' : sample.regime_cycles} regime cycles · {sample.oos_trades} out-of-sample trades
          </p>
        )}
      </>
    )}
  </Panel>
);

export default BenchmarkPanel;
