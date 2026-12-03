import { useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import AppShell from '../components/AppShell';
import { API_BASE } from '../types/investiq';
import { formatChartDate } from '../utils/storage';
import './PortfolioPage.css';

interface HoldingInput {
  symbol: string;
  weight: number;
}

interface PortfolioResult {
  holdings: { symbol: string; weight_pct: number }[];
  annualized_return_pct: number;
  annualized_volatility_pct: number;
  sharpe_ratio: number;
  historical_var_95_pct: number;
  diversification_ratio: number;
  correlation_matrix: { symbols: string[]; matrix: number[][] };
  equity_curve: { date: string; return_pct: number }[];
}

export default function PortfolioPage() {
  const [holdings, setHoldings] = useState<HoldingInput[]>([
    { symbol: 'AAPL', weight: 40 },
    { symbol: 'NVDA', weight: 35 },
    { symbol: 'RELIANCE.NS', weight: 25 },
  ]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PortfolioResult | null>(null);

  const updateHolding = (idx: number, field: 'symbol' | 'weight', val: string) => {
    setHoldings((prev) =>
      prev.map((h, i) =>
        i === idx
          ? { ...h, [field]: field === 'symbol' ? val.toUpperCase() : Number(val) || 0 }
          : h
      )
    );
  };

  const addRow = () => setHoldings((prev) => [...prev, { symbol: 'MSFT', weight: 20 }]);
  const removeRow = (idx: number) => setHoldings((prev) => prev.filter((_, i) => i !== idx));

  const runAnalysis = async (customHoldings = holdings) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/portfolio`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ holdings: customHoldings }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || 'Portfolio analysis failed.');
      setResult(data);
    } catch (err: any) {
      setError(err.message || 'Failed to analyze portfolio.');
    } finally {
      setLoading(false);
    }
  };

  const applyPreset = (preset: HoldingInput[]) => {
    setHoldings(preset);
    runAnalysis(preset);
  };

  const totalWeight = holdings.reduce((s, h) => s + (h.weight || 0), 0);

  return (
    <AppShell>
      <div className="t-container">
        <div className="t-card port-header">
          <div className="port-header-top">
            <div>
              <div className="t-label">Multi-Asset Risk &amp; Diversification Engine</div>
              <h1>Portfolio Analyzer</h1>
            </div>
            <div className="port-presets">
              <button
                type="button"
                className="term-pick-chip"
                onClick={() => applyPreset([{ symbol: 'AAPL', weight: 35 }, { symbol: 'NVDA', weight: 35 }, { symbol: 'MSFT', weight: 30 }])}
              >
                US Tech Trio
              </button>
              <button
                type="button"
                className="term-pick-chip"
                onClick={() => applyPreset([{ symbol: 'RELIANCE.NS', weight: 40 }, { symbol: 'TCS.NS', weight: 30 }, { symbol: 'HDFCBANK.NS', weight: 30 }])}
              >
                India Bluechip
              </button>
              <button
                type="button"
                className="term-pick-chip"
                onClick={() => applyPreset([{ symbol: 'AAPL', weight: 30 }, { symbol: 'RELIANCE.NS', weight: 35 }, { symbol: 'TSLA', weight: 35 }])}
              >
                Global Blend
              </button>
            </div>
          </div>

          <div className="port-rows">
            {holdings.map((h, idx) => (
              <div key={idx} className="port-row">
                <input
                  type="text"
                  className="term-search-input"
                  value={h.symbol}
                  onChange={(e) => updateHolding(idx, 'symbol', e.target.value)}
                  placeholder="Ticker (e.g. AAPL)"
                />
                <input
                  type="number"
                  className="term-search-input port-weight-input"
                  value={h.weight}
                  min={1}
                  onChange={(e) => updateHolding(idx, 'weight', e.target.value)}
                />
                <span className="port-pct-tag">%</span>
                {holdings.length > 2 && (
                  <button type="button" className="term-ghost-btn" onClick={() => removeRow(idx)}>
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="port-actions">
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <button type="button" className="term-ghost-btn" onClick={addRow}>
                + Add Holding
              </button>
              <span className="port-weight-note">
                Total weight: <strong>{totalWeight}%</strong> (auto-normalized)
              </span>
            </div>
            <button
              type="button"
              className="term-analyze-btn"
              onClick={() => runAnalysis()}
              disabled={loading}
            >
              {loading ? 'Computing Risk…' : '📊 Analyze Portfolio'}
            </button>
          </div>
        </div>

        {error && <div className="term-error-box">⚠️ {error}</div>}

        {result && !loading && (
          <div className="port-results">
            <div className="port-kpi-row">
              <div className="t-card port-kpi">
                <span>1Y Annualized Return</span>
                <strong style={{ color: result.annualized_return_pct >= 0 ? '#10b981' : '#e11d48' }}>
                  {result.annualized_return_pct >= 0 ? '+' : ''}{result.annualized_return_pct}%
                </strong>
              </div>
              <div className="t-card port-kpi">
                <span>Annualized Volatility</span>
                <strong>{result.annualized_volatility_pct}%</strong>
              </div>
              <div className="t-card port-kpi">
                <span>Sharpe Ratio</span>
                <strong style={{ color: result.sharpe_ratio >= 1 ? '#10b981' : 'var(--t-ink)' }}>
                  {result.sharpe_ratio}
                </strong>
              </div>
              <div className="t-card port-kpi">
                <span>95% Daily VaR</span>
                <strong style={{ color: '#e11d48' }}>{result.historical_var_95_pct}%</strong>
              </div>
              <div className="t-card port-kpi">
                <span>Diversification Ratio</span>
                <strong style={{ color: 'var(--t-accent)' }}>{result.diversification_ratio}x</strong>
              </div>
            </div>

            <div className="port-two-col">
              <div className="t-card port-panel">
                <div className="t-label" style={{ marginBottom: 14 }}>1-Year Cumulative Portfolio Return</div>
                <div style={{ width: '100%', height: 260 }}>
                  <ResponsiveContainer width="100%" height={260}>
                    <AreaChart data={result.equity_curve} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="portGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#10b981" stopOpacity={0.28} />
                          <stop offset="100%" stopColor="#10b981" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--t-grid)" vertical={false} />
                      <XAxis dataKey="date" tickFormatter={formatChartDate} minTickGap={28} tick={{ fill: 'var(--t-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis tickFormatter={(v) => `${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(0)}%`} tick={{ fill: 'var(--t-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <Tooltip
                        labelFormatter={(l) => formatChartDate(String(l))}
                        formatter={(val) => [`${Number(val) >= 0 ? '+' : ''}${Number(val).toFixed(2)}%`, 'Portfolio']}
                        contentStyle={{ background: 'var(--t-modal)', border: '1px solid var(--t-border)', borderRadius: 12, color: 'var(--t-ink)' }}
                      />
                      <Area type="monotone" dataKey="return_pct" stroke="#10b981" strokeWidth={2.4} fill="url(#portGrad)" dot={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="t-card port-panel">
                <div className="t-label" style={{ marginBottom: 14 }}>Pairwise Correlation Matrix</div>
                <div className="cmp-table-wrap">
                  <table className="corr-table">
                    <thead>
                      <tr>
                        <th />
                        {result.correlation_matrix.symbols.map((s) => (
                          <th key={s}>{s}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {result.correlation_matrix.symbols.map((rowSym, rIdx) => (
                        <tr key={rowSym}>
                          <th>{rowSym}</th>
                          {result.correlation_matrix.matrix[rIdx].map((val, cIdx) => {
                            const bg =
                              rIdx === cIdx
                                ? 'rgba(0, 212, 255, 0.14)'
                                : val > 0.65
                                ? 'rgba(244, 63, 94, 0.16)'
                                : val < 0.25
                                ? 'rgba(16, 185, 129, 0.16)'
                                : 'rgba(245, 158, 11, 0.12)';
                            return (
                              <td key={cIdx} style={{ background: bg }}>
                                {val.toFixed(2)}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
