import React, { useState } from 'react';
import { buttonStyle, colors, ErrorBox, inputStyle } from './common';

// A confirmation that names the effect and requires a written reason.
const ApproveDialog = ({ title, effect, confirmLabel, color, onConfirm, onCancel }) => {
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const confirm = async () => {
    setBusy(true);
    const failure = await onConfirm(reason.trim());
    if (failure) {
      setError(failure);
      setBusy(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1050, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div role="dialog" aria-label={title} style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: 6, padding: 20, width: 440 }}>
        <h6 style={{ color: colors.text }}>{title}</h6>
        <p style={{ color: colors.muted, fontSize: 13 }}>{effect}</p>
        <ErrorBox>{error}</ErrorBox>
        <textarea className="form-control mb-3" rows="3" style={inputStyle} placeholder="Reason (at least 10 characters)"
          value={reason} onChange={e => setReason(e.target.value)} />
        <div className="d-flex justify-content-end gap-2">
          <button type="button" className="btn btn-sm" style={{ ...buttonStyle(colors.muted) }} onClick={onCancel}>Cancel</button>
          <button type="button" className="btn btn-sm" style={buttonStyle(color)} disabled={busy || reason.trim().length < 10} onClick={confirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ApproveDialog;
