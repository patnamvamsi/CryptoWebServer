import React from 'react';
import { colors, num, Panel, pct, Table } from './common';

const TimescalePanel = ({ data, unavailable }) => (
  <Panel title="Timescales (same parameters, out of sample)" unavailable={!data && unavailable}>
    {data && (
      <Table head={['Bars', 'Sharpe', 'Max drawdown', 'Total return', 'Trades', 'Trade floor']}
        rows={Object.entries(data).map(([frame, row]) => (row.error
          ? [frame, <span key="e" style={{ color: colors.amber }}>could not run: {row.error}</span>, '', '', '', '']
          : [frame, num(row.sharpe), pct(row.mdd), pct(row.total_return), row.trades, row.floor_met ? 'met' : 'not met']))} />
    )}
  </Panel>
);

export default TimescalePanel;
