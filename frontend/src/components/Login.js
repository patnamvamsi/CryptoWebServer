import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { setTokens } from '../api';

const inputStyle = {
  backgroundColor: '#152232',
  border: '1px solid #2a3a4e',
  color: '#e0e6ed',
  borderRadius: '4px',
  fontSize: '13px',
};

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || 'Login failed');
        return;
      }
      setTokens({ ...data.data, username });
      navigate('/orders');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ maxWidth: 380, margin: '80px auto', backgroundColor: '#1a2836', border: '1px solid #2a3a4e', borderRadius: 6, padding: 24 }}>
      <h5 style={{ color: '#e0e6ed', fontSize: 16, fontWeight: 600, marginBottom: 8 }}>
        <span style={{ color: '#f0a500' }}>Vritti</span> sign in
      </h5>
      <p style={{ color: '#7a8ea0', fontSize: 13, marginBottom: 16 }}>Private LAN operator login.</p>
      {error && <p style={{ color: '#f6465d', fontSize: 13 }}>{error}</p>}
      <form onSubmit={submit}>
        <div className="mb-2">
          <label className="form-label" style={{ fontSize: 12, color: '#7a8ea0' }}>Username</label>
          <input className="form-control" style={inputStyle} value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" required />
        </div>
        <div className="mb-3">
          <label className="form-label" style={{ fontSize: 12, color: '#7a8ea0' }}>Password</label>
          <input type="password" className="form-control" style={inputStyle} value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required />
        </div>
        <button className="btn w-100" disabled={busy} style={{ backgroundColor: '#f0a500', color: '#0f1923', fontWeight: 600 }}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}
