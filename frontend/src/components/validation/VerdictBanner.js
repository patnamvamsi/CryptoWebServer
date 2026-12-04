import React, { useState } from 'react';
import ApproveDialog from './ApproveDialog';
import { buttonStyle, call, colors } from './common';

const COLOR = { approved: colors.green, needs_review: colors.amber, rejected: colors.red };

const VerdictBanner = ({ report, onChanged }) => {
  const [asking, setAsking] = useState(false);
  const exploratory = report.run_class === 'exploratory';
  const color = COLOR[report.verdict] || colors.muted;
  const text = report.verdict ? report.verdict.replace('_', ' ')
    : report.status === 'failed' ? 'run failed' : `no verdict (${report.kind} run)`;

  const approve = async reason => {
    const result = await call(`/api/validation/${report.validation_id}/approve`, { reason });
    if (!result.ok) return result.error;
    setAsking(false);
    onChanged(result.data);
    return null;
  };

  return (
    <div style={{ border: `1px solid ${color}`, borderRadius: 6, padding: '12px 16px', marginBottom: 16 }}>
      <div className="d-flex justify-content-between align-items-center">
        <div>
          <strong style={{ color, fontSize: 16, textTransform: 'uppercase' }}>{text}</strong>
          {exploratory && <span style={{ marginLeft: 10, border: `1px solid ${colors.amber}`, color: colors.amber, borderRadius: 3, padding: '1px 6px', fontSize: 11 }}>EXPLORATORY</span>}
          <div style={{ color: colors.muted, fontSize: 12 }}>
            {report.strategy} · {report.symbol} · {report.exchange} · {report.timeframe} · profile {report.profile_id} ({report.run_class})
          </div>
          {report.verdict_reason && <div style={{ color: colors.text, fontSize: 13 }}>{report.verdict_reason}</div>}
          {report.verdict_by && <div style={{ color: colors.muted, fontSize: 12 }}>decided by {report.verdict_by}</div>}
        </div>
        {report.verdict === 'needs_review' && !exploratory && (
          <button type="button" className="btn btn-sm" style={buttonStyle(colors.green)} onClick={() => setAsking(true)}>Approve…</button>
        )}
      </div>
      {asking && (
        <ApproveDialog title="Approve this validation run" confirmLabel="Approve" color={colors.green}
          effect="Changes the verdict from needs review to approved. It is recorded under your username and cannot be undone."
          onConfirm={approve} onCancel={() => setAsking(false)} />
      )}
    </div>
  );
};

export default VerdictBanner;
