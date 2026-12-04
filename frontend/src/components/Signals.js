import React, { useEffect, useState } from 'react';
import { apiFetch } from '../api';

export default function Signals() {
  const [intents, setIntents] = useState([]);
  const [error, setError] = useState(null);

  const refresh = async () => {
    try {
      const res = await apiFetch('/api/signals/intents');
      const data = await res.json();
      if (data.success) setIntents(data.data.intents || []);
      else setError(data.error);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 2000);
    return () => clearInterval(id);
  }, []);

  return (
    <div style={{ padding: '24px 0' }}>
      <h4 style={{ color: '#e0e6ed', fontSize: 16, fontWeight: 600 }}>Signals</h4>
      {error && <p style={{ color: '#f6465d', fontSize: 13 }}>{String(error)}</p>}
      {intents.length === 0 ? (
        <p style={{ color: '#7a8ea0', fontSize: 13 }}>No ingested intents</p>
      ) : (
        <table className="table table-sm" style={{ color: '#e0e6ed', fontSize: 12 }}>
          <thead>
            <tr><th>Source</th><th>Symbol</th><th>Side</th><th>as_of</th></tr>
          </thead>
          <tbody>
            {intents.map(i => (
              <tr key={i.intent_id}>
                <td>{i.source}</td>
                <td>{i.symbol}</td>
                <td>{i.side}</td>
                <td>{i.as_of}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
