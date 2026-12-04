import React from 'react';
import { colors, Panel, STATUS_COLOR } from './common';

// The report carries the bull and bear split in the regime gate record.
const RegimePanel = ({ gate, unavailable }) => (
  <Panel title="Regimes (bull and bear)" unavailable={(!gate && unavailable) || (gate && gate.status === 'NA' && gate.na_reason)}>
    {gate && (
      <>
        <span style={{ color: STATUS_COLOR[gate.status], fontWeight: 600 }}>{gate.status}</span>
        {gate.detail.split('; ').map(line => <div key={line} style={{ color: colors.text }}>{line}</div>)}
      </>
    )}
  </Panel>
);

export default RegimePanel;
