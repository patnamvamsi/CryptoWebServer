import React, { useEffect, useState } from 'react';
import ValidationReport from './ValidationReport';
import { buttonStyle, call, colors, ErrorBox, Panel } from './common';

const POLL_MS = 5000;

const ValidationStatus = ({ validationId, onClose }) => {
  const [progress, setProgress] = useState(null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let stopped = false;
    let timer = null;
    setProgress(null);
    setReport(null);
    setError(null);
    const poll = async () => {
      const result = await call(`/api/validation/${validationId}/status`);
      if (stopped) return;
      if (result.ok) {
        setProgress(result.data);
        setError(null);
        if (['completed', 'failed'].includes(result.data.status)) {
          const full = await call(`/api/validation/${validationId}`);
          if (stopped) return;
          if (full.ok) {
            setReport(full.data);
            return;
          }
          setError(full.error);
        }
      } else {
        setError(result.error);
        if (result.status === 404) return;
      }
      timer = setTimeout(poll, POLL_MS);
    };
    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [validationId]);

  return (
    <>
      <div className="d-flex justify-content-end mb-2">
        <button type="button" className="btn btn-sm" style={buttonStyle(colors.muted)} onClick={onClose}>Back to validation</button>
      </div>
      <ErrorBox>{error}</ErrorBox>
      {!report && (
        <Panel title={`Validation ${validationId}`}>
          {progress ? (
            <>
              <div>Status: <strong>{progress.status}</strong></div>
              <div>Stage: {progress.stage || 'waiting for a worker'}</div>
              {progress.stage_note && <div style={{ color: colors.muted }}>{progress.stage_note}</div>}
              <ErrorBox>{progress.error_message}</ErrorBox>
            </>
          ) : 'Loading…'}
        </Panel>
      )}
      {report && <ValidationReport report={report} onChanged={setReport} />}
    </>
  );
};

export default ValidationStatus;
