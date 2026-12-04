import React, { useEffect, useState } from 'react';
import { apiFetch } from '../api';

const inputStyle = {
  backgroundColor: '#152232',
  border: '1px solid #2a3a4e',
  color: '#e0e6ed',
  borderRadius: '4px',
  fontSize: '13px',
};

const card = {
  backgroundColor: '#1a2836',
  border: '1px solid #2a3a4e',
  borderRadius: '6px',
  padding: '16px',
  marginBottom: '16px',
};

const overlay = {
  position: 'fixed',
  inset: 0,
  backgroundColor: 'rgba(15, 25, 35, 0.72)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 40,
  padding: '16px',
};

export default function Orders() {
  const [mode, setMode] = useState('paper');
  const [venue, setVenue] = useState('binance');
  const [symbol, setSymbol] = useState('BTCUSDT');
  const [side, setSide] = useState('BUY');
  const [orderType, setOrderType] = useState('MARKET');
  const [qty, setQty] = useState('');
  const [limitPrice, setLimitPrice] = useState('');
  const [orders, setOrders] = useState([]);
  const [positions, setPositions] = useState([]);
  const [fills, setFills] = useState([]);
  const [kill, setKill] = useState({ kill_engaged: false });
  const [risk, setRisk] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [killReason, setKillReason] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  const live = (risk && risk.live) || {};
  const confirmPhrase = live.confirm_phrase || 'CONFIRM';
  const liveArmed = Boolean(live.armed);
  const quote = ((live.symbols || []).find(s => s.symbol === symbol.toUpperCase()) || {});

  const refresh = async () => {
    try {
      const [o, p, f, k, r] = await Promise.all([
        apiFetch(`/api/oms/orders?mode=${mode}`).then(res => res.json()),
        apiFetch(`/api/oms/positions?mode=${mode}`).then(res => res.json()),
        apiFetch('/api/oms/fills').then(res => res.json()),
        apiFetch('/api/oms/kill').then(res => res.json()),
        apiFetch('/api/oms/risk').then(res => res.json()),
      ]);
      if (o.success) setOrders(o.data.orders || []);
      if (p.success) setPositions(p.data.positions || []);
      if (f.success) setFills(f.data.fills || []);
      if (k.success) setKill(k.data);
      if (r.success) setRisk(r.data);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 2000);
    return () => clearInterval(id);
  }, [mode]);

  const buildBody = () => {
    const body = {
      venue,
      symbol: symbol.toUpperCase(),
      side,
      order_type: orderType,
      mode,
      source: 'manual',
    };
    if (qty) {
      if (venue === 'zerodha') body.qty_shares = parseInt(qty, 10);
      else body.qty = parseFloat(qty);
    }
    if (orderType === 'LIMIT' && limitPrice) body.limit_price = parseFloat(limitPrice);
    return body;
  };

  const sendOrder = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await apiFetch('/api/oms/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildBody()),
      });
      const data = await response.json();
      if (!data.success) {
        const reason = (data.detail && data.detail.reason) || data.detail || data.error || 'Order rejected';
        setError(typeof reason === 'string' ? reason : JSON.stringify(reason));
      }
      setConfirmOpen(false);
      setConfirmText('');
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (mode === 'live') {
      setConfirmText('');
      setConfirmOpen(true);
      return;
    }
    await sendOrder();
  };

  const toggleKill = async (engaged) => {
    setBusy(true);
    try {
      const response = await apiFetch('/api/oms/kill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engaged, reason: killReason || (engaged ? 'operator kill' : 'operator resume'), actor: 'desktop' }),
      });
      const data = await response.json();
      if (!data.success) setError((typeof data.detail === 'string' && data.detail) || data.error || 'Kill switch failed');
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const qtyHint = venue === 'zerodha'
    ? 'Qty (shares)'
    : (mode === 'live' ? 'Qty (blank = exchange min notional)' : 'Qty (blank = default notional)');

  return (
    <div style={{ padding: '24px 0' }}>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h4 style={{ color: '#e0e6ed', fontSize: '16px', fontWeight: 600, margin: 0 }}>Orders</h4>
        <div className="d-flex gap-2 align-items-center">
          <select className="form-select form-select-sm" style={{ ...inputStyle, width: 120 }} value={mode} onChange={e => setMode(e.target.value)}>
            <option value="paper">Paper</option>
            <option value="live">Live</option>
          </select>
          <span className="badge" style={{
            backgroundColor: kill.kill_engaged ? 'rgba(246,70,93,0.15)' : 'rgba(14,203,129,0.15)',
            color: kill.kill_engaged ? '#f6465d' : '#0ecb81',
            border: '1px solid currentColor',
          }}>
            {kill.kill_engaged ? 'KILL ON' : 'KILL OFF'}
          </span>
        </div>
      </div>

      {mode === 'live' && (
        <div style={{
          ...card,
          borderColor: liveArmed ? 'rgba(246,70,93,0.45)' : 'rgba(240,165,0,0.45)',
          color: liveArmed ? '#f6465d' : '#f0a500',
          fontSize: 13,
        }}>
          {liveArmed
            ? `LIVE ARMED${live.testnet ? ' (testnet)' : ' (MAINNET)'}. Blank qty uses ${quote.min_notional != null ? quote.min_notional + ' quote min-notional' : 'the symbol MIN_NOTIONAL from exchangeInfo'}, not 10 USDT.`
            : 'Live is disarmed. Backend requires LIVE_TRADING_ENABLED and ALLOW_LIVE. The confirm modal still runs; the order will 409 until you arm.'}
          {quote.tiny_qty != null && (
            <div style={{ color: '#7a8ea0', marginTop: 6 }}>
              {symbol.toUpperCase()} tiny ≈ {quote.tiny_qty} ({Number(quote.tiny_notional).toFixed(4)} quote) last={quote.last}
            </div>
          )}
        </div>
      )}

      {error && (
        <div style={{ ...card, borderColor: 'rgba(246,70,93,0.4)', color: '#f6465d', fontSize: 13 }}>{String(error)}</div>
      )}

      <div className="row">
        <div className="col-lg-4">
          <div style={card}>
            <h6 style={{ color: '#e0e6ed', fontSize: 13, fontWeight: 600 }}>{mode === 'live' ? 'Live ticket' : 'Paper ticket'}</h6>
            <form onSubmit={submit}>
              <div className="mb-2">
                <label className="form-label" style={{ fontSize: 12 }}>Venue</label>
                <select className="form-select" style={inputStyle} value={venue} onChange={e => {
                  setVenue(e.target.value);
                  setSymbol(e.target.value === 'zerodha' ? 'RELIANCE' : 'BTCUSDT');
                }}>
                  <option value="binance">Binance</option>
                  <option value="zerodha">Zerodha</option>
                </select>
              </div>
              <div className="mb-2">
                <label className="form-label" style={{ fontSize: 12 }}>Symbol</label>
                <input className="form-control" style={inputStyle} value={symbol} onChange={e => setSymbol(e.target.value)} />
              </div>
              <div className="row mb-2">
                <div className="col-6">
                  <select className="form-select" style={inputStyle} value={side} onChange={e => setSide(e.target.value)}>
                    <option>BUY</option>
                    <option>SELL</option>
                  </select>
                </div>
                <div className="col-6">
                  <select className="form-select" style={inputStyle} value={orderType} onChange={e => setOrderType(e.target.value)}>
                    <option>MARKET</option>
                    <option>LIMIT</option>
                  </select>
                </div>
              </div>
              <div className="mb-2">
                <label className="form-label" style={{ fontSize: 12 }}>{qtyHint}</label>
                <input className="form-control" style={inputStyle} value={qty} onChange={e => setQty(e.target.value)} />
              </div>
              {orderType === 'LIMIT' && (
                <div className="mb-2">
                  <label className="form-label" style={{ fontSize: 12 }}>Limit</label>
                  <input className="form-control" style={inputStyle} value={limitPrice} onChange={e => setLimitPrice(e.target.value)} />
                </div>
              )}
              <button
                className="btn w-100"
                disabled={busy || kill.kill_engaged}
                style={{
                  backgroundColor: mode === 'live' ? '#f6465d' : '#f0a500',
                  color: mode === 'live' ? '#fff' : '#0f1923',
                  fontWeight: 600,
                }}
              >
                {busy ? 'Submitting…' : (mode === 'live' ? 'Submit LIVE order…' : 'Submit paper order')}
              </button>
            </form>
          </div>

          <div style={card}>
            <h6 style={{ color: '#e0e6ed', fontSize: 13, fontWeight: 600 }}>Kill switch</h6>
            <p style={{ color: '#7a8ea0', fontSize: 12 }}>
              Postgres is the source of truth. Survives Redis restart. Blocks new paper and live submits.
            </p>
            <input className="form-control mb-2" style={inputStyle} placeholder="Reason" value={killReason} onChange={e => setKillReason(e.target.value)} />
            {kill.kill_engaged ? (
              <button className="btn btn-sm w-100" disabled={busy} onClick={() => toggleKill(false)} style={{ backgroundColor: '#0ecb81', color: '#0f1923' }}>Disengage</button>
            ) : (
              <button className="btn btn-sm w-100" disabled={busy} onClick={() => toggleKill(true)} style={{ backgroundColor: '#f6465d', color: '#fff' }}>Engage kill</button>
            )}
          </div>
        </div>

        <div className="col-lg-8">
          <div style={card}>
            <h6 style={{ color: '#e0e6ed', fontSize: 13, fontWeight: 600 }}>{mode === 'live' ? 'Live positions' : 'Paper positions'}</h6>
            {positions.length === 0 ? <p style={{ color: '#7a8ea0', fontSize: 13 }}>No positions</p> : (
              <table className="table table-sm" style={{ color: '#e0e6ed', fontSize: 12 }}>
                <thead><tr><th>Venue</th><th>Symbol</th><th>Qty</th><th>Avg</th><th>Last</th><th>uPnL</th></tr></thead>
                <tbody>
                  {positions.map(p => (
                    <tr key={`${p.venue}-${p.symbol}`}>
                      <td>{p.venue}</td><td>{p.symbol}</td>
                      <td>{p.qty}</td><td>{p.avg_price && p.avg_price.toFixed ? p.avg_price.toFixed(4) : p.avg_price}</td>
                      <td>{p.last || '—'}</td>
                      <td>{p.unrealized_pnl != null ? Number(p.unrealized_pnl).toFixed(4) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div style={card}>
            <h6 style={{ color: '#e0e6ed', fontSize: 13, fontWeight: 600 }}>Orders</h6>
            {orders.length === 0 ? <p style={{ color: '#7a8ea0', fontSize: 13 }}>No orders</p> : (
              <table className="table table-sm" style={{ color: '#e0e6ed', fontSize: 12 }}>
                <thead><tr><th>Status</th><th>Side</th><th>Symbol</th><th>Qty</th><th>Fill px</th></tr></thead>
                <tbody>
                  {orders.map(o => (
                    <tr key={o.order_id}>
                      <td>{o.status}</td><td>{o.side}</td><td>{o.symbol}</td>
                      <td>{o.qty}</td><td>{o.avg_fill_price || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div style={card}>
            <h6 style={{ color: '#e0e6ed', fontSize: 13, fontWeight: 600 }}>Fills</h6>
            {fills.length === 0 ? <p style={{ color: '#7a8ea0', fontSize: 13 }}>No fills</p> : (
              <table className="table table-sm" style={{ color: '#e0e6ed', fontSize: 12 }}>
                <thead><tr><th>Time</th><th>Price</th><th>Qty</th><th>Comm</th></tr></thead>
                <tbody>
                  {fills.slice(0, 20).map(f => (
                    <tr key={f.fill_id}>
                      <td>{f.ts}</td><td>{f.price}</td><td>{f.qty}</td><td>{f.commission}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {confirmOpen && (
        <div style={overlay} role="dialog" aria-modal="true" aria-labelledby="live-confirm-title">
          <div style={{ ...card, maxWidth: 420, width: '100%', marginBottom: 0, borderColor: 'rgba(246,70,93,0.5)' }}>
            <h6 id="live-confirm-title" style={{ color: '#f6465d', fontSize: 14, fontWeight: 700 }}>LIVE order — real send</h6>
            <p style={{ color: '#e0e6ed', fontSize: 13, marginBottom: 8 }}>
              {side} {orderType} {symbol.toUpperCase()} on {venue}
              {qty ? ` qty=${qty}` : ' (exchange min notional)'}
              {live.testnet ? ' via Binance testnet.' : ' via Binance MAINNET.'}
            </p>
            {quote.min_notional != null && !qty && (
              <p style={{ color: '#7a8ea0', fontSize: 12 }}>
                Min notional {quote.min_notional} → tiny qty {quote.tiny_qty} (not 10 USDT).
              </p>
            )}
            {!liveArmed && (
              <p style={{ color: '#f0a500', fontSize: 12 }}>
                Flags are off. Confirm still posts; Decision Engine will reject with live_disabled.
              </p>
            )}
            <label className="form-label" style={{ fontSize: 12 }}>Type {confirmPhrase} to send</label>
            <input
              className="form-control mb-3"
              style={inputStyle}
              value={confirmText}
              onChange={e => setConfirmText(e.target.value)}
              autoFocus
            />
            <div className="d-flex gap-2">
              <button
                className="btn flex-fill"
                disabled={busy}
                onClick={() => { setConfirmOpen(false); setConfirmText(''); }}
                style={{ backgroundColor: '#152232', color: '#e0e6ed', border: '1px solid #2a3a4e' }}
              >
                Cancel
              </button>
              <button
                className="btn flex-fill"
                disabled={busy || confirmText !== confirmPhrase || kill.kill_engaged}
                onClick={sendOrder}
                style={{ backgroundColor: '#f6465d', color: '#fff', fontWeight: 600 }}
              >
                {busy ? 'Sending…' : 'Send live order'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
