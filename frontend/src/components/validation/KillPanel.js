import React, { useEffect, useState } from 'react';
import ApproveDialog from './ApproveDialog';
import { buttonStyle, call, colors, ErrorBox, Panel } from './common';

const KillPanel = () => {
  const [kill, setKill] = useState(null);
  const [error, setError] = useState(null);
  const [asking, setAsking] = useState(false);

  const load = async () => {
    const result = await call('/api/oms/kill');
    setKill(result.ok ? result.data : null);
    setError(result.error);
  };
  useEffect(() => { load(); }, []);

  const engaged = Boolean(kill && kill.kill_engaged);
  const change = async reason => {
    const result = await call('/api/oms/kill', { engaged: !engaged, reason });
    if (!result.ok) return result.error;
    setAsking(false);
    await load();
    return null;
  };
  const why = kill && `Engaged by ${kill.engaged_by || 'unknown'}${kill.engaged_at ? ` at ${kill.engaged_at}` : ''}: ${kill.kill_reason || 'no reason recorded'}`;

  return (
    <Panel title="Kill switch" aside={<button type="button" className="btn btn-sm" style={buttonStyle(colors.muted)} onClick={load}>Refresh</button>}>
      <ErrorBox>{error && `Kill status unreadable: ${error}`}</ErrorBox>
      {kill && (
        <>
          <strong style={{ color: engaged ? colors.red : colors.green }}>{engaged ? 'KILL ON' : 'KILL OFF'}</strong>
          {engaged && <div style={{ color: colors.muted }}>{why}</div>}
          <div className="mt-2">
            <button type="button" className="btn btn-sm" style={buttonStyle(engaged ? colors.green : colors.red)} onClick={() => setAsking(true)}>
              {engaged ? 'Release…' : 'Engage…'}
            </button>
          </div>
        </>
      )}
      {asking && (
        <ApproveDialog title={engaged ? 'Release the kill switch' : 'Engage the kill switch'} confirmLabel={engaged ? 'Release' : 'Engage'}
          color={engaged ? colors.green : colors.red}
          effect={engaged ? `New paper and live order submits will be accepted again. ${why}` : 'All new paper and live order submits will be blocked until it is released.'}
          onConfirm={change} onCancel={() => setAsking(false)} />
      )}
    </Panel>
  );
};

export default KillPanel;
