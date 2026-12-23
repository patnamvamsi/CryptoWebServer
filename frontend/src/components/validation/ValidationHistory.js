import React, { useEffect, useState } from 'react';
import { buttonStyle, call, colors, day, ErrorBox, Panel, Table } from './common';

const ValidationHistory = ({ onOpen }) => {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const load = async () => {
    const result = await call('/api/validation/history?limit=100');
    if (result.ok) setItems(result.data.items);
    setError(result.error);
  };
  useEffect(() => { load(); }, []);
  return (
    <Panel title="Validation runs" unavailable={!items && (error ? 'history could not be loaded' : 'loading')}
      aside={<button type="button" className="btn btn-sm" style={buttonStyle(colors.muted)} onClick={load}>Refresh</button>}>
      <ErrorBox>{error}</ErrorBox>
      <Table head={['Created', 'Strategy', 'Symbol', 'Bars', 'Kind', 'Status', 'Verdict', '']}
        rows={(items || []).map(i => [day(i.created_at), i.strategy, i.symbol, i.timeframe, i.kind, i.status,
          i.verdict ? i.verdict.replace('_', ' ') : '—',
          <button key="o" type="button" className="btn btn-sm" style={buttonStyle()} onClick={() => onOpen(i.validation_id)}>Open</button>])} />
    </Panel>
  );
};

export default ValidationHistory;
