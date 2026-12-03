import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AppShell from '../components/AppShell';
import { API_BASE, type HistoryEntry } from '../types/investiq';
import {
  clearAnalysisHistory,
  getAnalysisHistory,
  getWatchlist,
  toggleWatchlistSymbol,
} from '../utils/storage';

interface AlertItem {
  id: number;
  symbol: string;
  alert_type: string;
  target_price?: number | null;
  baseline_signal?: string | null;
  latest_signal?: string | null;
  latest_price?: number | null;
  triggered: boolean;
}

export default function WatchlistPage() {
  const navigate = useNavigate();
  const [watchlist, setWatchlist] = useState<string[]>(() => getWatchlist());
  const [history, setHistory] = useState<HistoryEntry[]>(() => getAnalysisHistory());
  const [newTicker, setNewTicker] = useState('');

  // Alerts state
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [alertSymbol, setAlertSymbol] = useState('AAPL');
  const [alertType, setAlertType] = useState('signal_flip');
  const [alertPrice, setAlertPrice] = useState('');

  const loadAlerts = () => {
    fetch(`${API_BASE}/alerts`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => Array.isArray(data) && setAlerts(data))
      .catch(() => {});
  };

  useEffect(() => {
    loadAlerts();
    fetch(`${API_BASE}/history?limit=30`)
      .then((res) => (res.ok ? res.json() : []))
      .then((rows: Array<{
        symbol: string;
        resolved_symbol: string;
        final_signal: string;
        confidence_score: number;
        price?: number | null;
        currency: string;
        created_at: number;
      }>) => {
        if (Array.isArray(rows) && rows.length > 0) {
          setHistory(
            rows.map((r) => ({
              symbol: r.symbol,
              resolved_symbol: r.resolved_symbol,
              signal: r.final_signal,
              confidence: r.confidence_score,
              price: r.price,
              currency: r.currency,
              timestamp: new Date(r.created_at * 1000).toISOString(),
            }))
          );
        }
      })
      .catch(() => {});
  }, []);

  const handleAdd = () => {
    const clean = newTicker.trim().toUpperCase();
    if (!clean) return;
    if (!watchlist.includes(clean)) {
      setWatchlist(toggleWatchlistSymbol(clean));
    }
    setNewTicker('');
  };

  const handleCreateAlert = async () => {
    const sym = alertSymbol.trim().toUpperCase();
    if (!sym) return;
    const latestHist = history.find((h) => h.resolved_symbol === sym);
    await fetch(`${API_BASE}/alerts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        symbol: sym,
        alert_type: alertType,
        target_price: alertType !== 'signal_flip' && alertPrice ? Number(alertPrice) : null,
        baseline_signal: alertType === 'signal_flip' ? (latestHist?.signal || 'HOLD') : null,
      }),
    });
    setAlertPrice('');
    loadAlerts();
  };

  const handleDeleteAlert = async (id: number) => {
    await fetch(`${API_BASE}/alerts/${id}`, { method: 'DELETE' });
    loadAlerts();
  };

  return (
    <AppShell>
      <div className="t-container">
        <div className="t-card" style={{ padding: '24px 28px', marginBottom: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16 }}>
            <div>
              <div className="t-label">Portfolio &amp; Session Memory</div>
              <h1 style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.75rem', margin: '4px 0 0' }}>
                Watchlist &amp; Analysis History
              </h1>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <input
                type="text"
                className="term-search-input"
                style={{ width: 220 }}
                placeholder="Add ticker (e.g. MSFT)"
                value={newTicker}
                onChange={(e) => setNewTicker(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
              />
              <button type="button" className="term-analyze-btn" onClick={handleAdd}>
                + Add
              </button>
            </div>
          </div>
        </div>

        {/* Saved Watchlist */}
        <div style={{ marginBottom: 32 }}>
          <div className="t-label" style={{ marginBottom: 12 }}>Saved Watchlist ({watchlist.length})</div>
          {watchlist.length === 0 ? (
            <div className="t-card" style={{ padding: 28, textAlign: 'center', color: 'var(--t-text)' }}>
              No tickers saved yet. Add a ticker above or click <strong>☆ Add Watchlist</strong> on any analysis.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 14 }}>
              {watchlist.map((sym) => (
                <div key={sym} className="t-card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '1.15rem', fontFamily: 'Outfit, sans-serif' }}>{sym}</strong>
                    <button
                      type="button"
                      className="term-ghost-btn"
                      style={{ padding: '4px 9px', fontSize: '0.75rem' }}
                      onClick={() => setWatchlist(toggleWatchlistSymbol(sym))}
                    >
                      Remove
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="term-analyze-btn"
                      style={{ flex: 1, padding: '8px 12px', fontSize: '0.82rem' }}
                      onClick={() => navigate(`/analyze?symbol=${encodeURIComponent(sym)}`)}
                    >
                      Analyze →
                    </button>
                    <Link
                      to={`/compare?a=${encodeURIComponent(sym)}&b=AAPL`}
                      className="term-ghost-btn"
                    >
                      ⚖️
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Price & Signal-Flip Alerts */}
        <div style={{ marginBottom: 32 }}>
          <div className="t-label" style={{ marginBottom: 12 }}>Price &amp; Signal-Flip Alerts ({alerts.length})</div>
          <div className="t-card" style={{ padding: '18px 20px', marginBottom: 14, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text"
              className="term-search-input"
              style={{ width: 150 }}
              value={alertSymbol}
              onChange={(e) => setAlertSymbol(e.target.value)}
              placeholder="Symbol"
            />
            <select
              className="term-select"
              style={{ width: 170 }}
              value={alertType}
              onChange={(e) => setAlertType(e.target.value)}
            >
              <option value="signal_flip">Signal Flip</option>
              <option value="price_above">Price Above</option>
              <option value="price_below">Price Below</option>
            </select>
            {alertType !== 'signal_flip' && (
              <input
                type="number"
                className="term-search-input"
                style={{ width: 140 }}
                value={alertPrice}
                onChange={(e) => setAlertPrice(e.target.value)}
                placeholder="Target Price"
              />
            )}
            <button type="button" className="term-analyze-btn" onClick={handleCreateAlert}>
              + Set Alert
            </button>
          </div>

          {alerts.length > 0 && (
            <div className="t-card cmp-table-card">
              <div className="cmp-table-wrap">
                <table className="cmp-table">
                  <thead>
                    <tr>
                      <th>Symbol</th>
                      <th>Condition</th>
                      <th>Latest Signal / Price</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {alerts.map((al) => (
                      <tr key={al.id}>
                        <td><strong>{al.symbol}</strong></td>
                        <td>
                          {al.alert_type === 'signal_flip'
                            ? `Flip from ${al.baseline_signal || 'HOLD'}`
                            : `${al.alert_type === 'price_above' ? '≥' : '≤'} ${al.target_price}`}
                        </td>
                        <td>{al.latest_signal || '—'} {al.latest_price != null ? `(${al.latest_price})` : ''}</td>
                        <td>
                          <span className={`signal-pill ${al.triggered ? 'buy' : 'hold'}`}>
                            {al.triggered ? 'TRIGGERED' : 'WATCHING'}
                          </span>
                        </td>
                        <td>
                          <button type="button" className="term-ghost-btn" onClick={() => handleDeleteAlert(al.id)}>
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Analysis History */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div className="t-label">Recent Session Analyses ({history.length})</div>
            {history.length > 0 && (
              <button
                type="button"
                className="term-ghost-btn"
                onClick={() => {
                  clearAnalysisHistory();
                  setHistory([]);
                }}
              >
                Clear History
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <div className="t-card" style={{ padding: 28, textAlign: 'center', color: 'var(--t-text)' }}>
              No analyses recorded in this browser yet. <Link to="/analyze" style={{ color: 'var(--t-accent)' }}>Run your first analysis →</Link>
            </div>
          ) : (
            <div className="t-card cmp-table-card">
              <div className="cmp-table-wrap">
                <table className="cmp-table">
                  <thead>
                    <tr>
                      <th>Ticker</th>
                      <th>Verdict</th>
                      <th>Confidence</th>
                      <th>Last Price</th>
                      <th>Analyzed</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.resolved_symbol + h.timestamp}>
                        <td><strong>{h.resolved_symbol}</strong></td>
                        <td><span className={`signal-pill ${h.signal.toLowerCase()}`}>{h.signal}</span></td>
                        <td>{Math.round(h.confidence * 100)}%</td>
                        <td>{h.price != null ? `${h.currency}${h.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : '—'}</td>
                        <td style={{ color: 'var(--t-muted)', fontSize: '0.8rem' }}>
                          {new Date(h.timestamp).toLocaleString()}
                        </td>
                        <td>
                          <Link to={`/analyze?symbol=${encodeURIComponent(h.resolved_symbol)}`} className="term-ghost-btn">
                            Re-run →
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
