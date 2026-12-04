import React from 'react';
import { colors, num, Panel, STATUS_COLOR } from './common';

const GatesPanel = ({ gates, unavailable }) => (
  <Panel title="Gates" unavailable={!gates && unavailable}>
    <div className="row">
      {(gates || []).map(g => (
        <div className="col-md-6 col-lg-4 mb-3" key={g.gate}>
          <div style={{ border: `1px solid ${colors.border}`, borderLeft: `3px solid ${STATUS_COLOR[g.status]}`, borderRadius: 4, padding: 10, height: '100%' }}>
            <div className="d-flex justify-content-between">
              <strong>{g.name}</strong>
              <span style={{ color: STATUS_COLOR[g.status], fontWeight: 600 }}>{g.status}</span>
            </div>
            <div style={{ color: colors.muted, fontSize: 11 }}>{g.gate} · {g.rule} · {g.hard ? 'hard' : 'soft'}</div>
            <div style={{ fontSize: 12 }}>
              {g.metric ? `${g.metric}: ${num(g.actual, 4)} vs threshold ${num(g.threshold, 4)}` : 'no measured value'}
            </div>
            <div style={{ color: colors.muted, fontSize: 12 }}>{g.detail}</div>
            {g.na_reason && g.na_reason !== g.detail && <div style={{ color: colors.amber, fontSize: 12 }}>NA: {g.na_reason}</div>}
            {g.book_ref && <div style={{ color: colors.muted, fontSize: 11 }}>{g.book_ref}</div>}
          </div>
        </div>
      ))}
    </div>
  </Panel>
);

export default GatesPanel;
