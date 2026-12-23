import React, { useEffect, useState } from 'react';
import ApproveDialog from './ApproveDialog';
import { buttonStyle, call, colors, ErrorBox, inputStyle, Panel, show, Table } from './common';

const asText = v => (typeof v === 'string' ? v : JSON.stringify(v));

function parse(text, original) {
  if (typeof original === 'string') return text;
  return JSON.parse(text);
}

const ProfilesScreen = () => {
  const [data, setData] = useState(null);
  const [selectedId, setSelectedId] = useState('baseline');
  const [edits, setEdits] = useState(null);       // null = viewing; object = cloning
  const [name, setName] = useState('');
  const [promoting, setPromoting] = useState(false);
  const [error, setError] = useState(null);

  const load = async () => {
    const result = await call('/api/validation/profiles');
    if (result.ok) setData(result.data);
    else setError(result.error);
  };
  useEffect(() => { load(); }, []);

  if (!data) return <Panel title="Profiles" unavailable={error || 'loading'} />;
  const selected = data.profiles.find(p => p.id === selectedId) || data.profiles[0];
  const baseline = data.profiles.find(p => p.id === 'baseline');

  const save = async () => {
    const changes = {};
    for (const [key, text] of Object.entries(edits)) {
      if (text === asText(selected.settings[key])) continue;
      try {
        changes[key] = parse(text, selected.settings[key]);
      } catch (e) {
        setError(`${key}: "${text}" is not a valid value`);
        return;
      }
    }
    const result = await call('/api/validation/profiles', { parent_id: selected.id, name, changes });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    setEdits(null);
    setName('');
    await load();
    setSelectedId(result.data.id);
  };

  const promote = async reason => {
    const result = await call(`/api/validation/profiles/${selected.id}/promote`, { reason });
    if (!result.ok) return result.error;
    setPromoting(false);
    await load();
    return null;
  };

  return (
    <>
      <ErrorBox>{error}</ErrorBox>
      <Panel title="Profiles">
        <Table head={['Name', 'Status', 'Created by', '']}
          rows={data.profiles.map(p => [p.name, p.status, p.created_by,
            <button key="s" type="button" className="btn btn-sm" style={buttonStyle(p.id === selected.id ? colors.amber : colors.muted)}
              onClick={() => { setSelectedId(p.id); setEdits(null); setError(null); }}>View</button>])} />
      </Panel>
      <Panel title={edits ? `Clone of ${selected.name}` : `${selected.name} (${selected.status})`}
        aside={!edits && (
          <div className="d-flex gap-2">
            <button type="button" className="btn btn-sm" style={buttonStyle()}
              onClick={() => setEdits(Object.fromEntries(Object.entries(selected.settings).map(([k, v]) => [k, asText(v)])))}>Clone and edit</button>
            {selected.status === 'exploratory' && <button type="button" className="btn btn-sm" style={buttonStyle(colors.green)} onClick={() => setPromoting(true)}>Promote…</button>}
          </div>
        )}>
        {selected.reason && <p style={{ color: colors.muted, fontSize: 12 }}>Promoted by {selected.promoted_by}: {selected.reason}</p>}
        <Table head={['Setting', 'Class', 'Baseline', edits ? 'New value' : 'This profile']}
          rows={Object.entries(selected.settings).map(([key, value]) => {
            const base = baseline ? baseline.settings[key] : undefined;
            const current = edits ? edits[key] : asText(value);
            const differs = base !== undefined && current !== asText(base);
            return [key, data.settings[key] ? data.settings[key].class : '', show(base), edits
              ? <input key="i" className="form-control form-control-sm" style={{ ...inputStyle, borderColor: differs ? colors.amber : colors.border }} value={current} onChange={e => setEdits({ ...edits, [key]: e.target.value })} />
              : <span key="v" style={{ color: differs ? colors.amber : colors.text }}>{show(value)}{differs ? ' (differs)' : ''}</span>];
          })} />
        {edits && (
          <div className="d-flex gap-2 mt-3">
            <input className="form-control" style={inputStyle} placeholder="Name of the new profile" value={name} onChange={e => setName(e.target.value)} />
            <button type="button" className="btn btn-sm" style={buttonStyle()} disabled={!name.trim()} onClick={save}>Save as exploratory</button>
            <button type="button" className="btn btn-sm" style={buttonStyle(colors.muted)} onClick={() => setEdits(null)}>Cancel</button>
          </div>
        )}
      </Panel>
      {promoting && (
        <ApproveDialog title={`Promote ${selected.name} to official`} confirmLabel="Promote" color={colors.green}
          effect="Runs using this profile can then be approved. The promotion is recorded under your username. Loosened rules are refused."
          onConfirm={promote} onCancel={() => setPromoting(false)} />
      )}
    </>
  );
};

export default ProfilesScreen;
