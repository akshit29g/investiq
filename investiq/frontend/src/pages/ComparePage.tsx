import { useState, useMemo, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import AppShell from '../components/AppShell';
import { API_BASE, type AnalysisResult, type AgentAnalysis } from '../types/investiq';
import { formatChartDate, formatMarketCap } from '../utils/storage';
import './ComparePage.css';

type Timeframe = '1M' | '3M' | '6M' | '1Y';
const TF_DAYS: Record<Timeframe, number> = { '1M': 22, '3M': 63, '6M': 126, '1Y': 260 };

export default function ComparePage() {
  const [searchParams] = useSearchParams();
  const [symA, setSymA] = useState(searchParams.get('a') || 'AAPL');
  const [symB, setSymB] = useState(searchParams.get('b') || 'NVDA');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [resA, setResA] = useState<AnalysisResult | null>(null);
  const [resB, setResB] = useState<AnalysisResult | null>(null);
  const [timeframe, setTimeframe] = useState<Timeframe>('3M');

  const runCompare = async (a = symA, b = symB) => {
    const tA = a.trim();
    const tB = b.trim();
    if (!tA || !tB) return;
    setLoading(true);
    setError('');
    try {
      const [rA, rB] = await Promise.all([
        fetch(`${API_BASE}/analyze`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ symbol: tA }),
        }),
        fetch(`${API_BASE}/analyze`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ symbol: tB }),
        }),
      ]);
      if (!rA.ok || !rB.ok) {
        const errA = !rA.ok ? await rA.json().catch(() => ({})) : {};
        const errB = !rB.ok ? await rB.json().catch(() => ({})) : {};
        throw new Error(errA.detail || errB.detail || 'Comparison request failed.');
      }
      setResA(await rA.json());
      setResB(await rB.json());
    } catch (err: any) {
      setError(err.message || 'Failed to compare equities.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (searchParams.get('a') && searchParams.get('b')) {
      runCompare(searchParams.get('a')!, searchParams.get('b')!);
    }
  }, []);

  const chartData = useMemo(() => {
    if (!resA?.price_history?.length || !resB?.price_history?.length) return [];
    const sliceA = resA.price_history.slice(-TF_DAYS[timeframe]);
    const mapB = new Map(resB.price_history.map((p) => [p.date, p.close]));
    const aligned = sliceA
      .filter((p) => mapB.has(p.date))
      .map((p) => ({ date: p.date, a: p.close, b: mapB.get(p.date)! }));
    if (aligned.length < 2) return [];
    const baseA = aligned[0].a;
    const baseB = aligned[0].b;
    return aligned.map((pt) => ({
      date: pt.date,
      pctA: Number((((pt.a - baseA) / baseA) * 100).toFixed(2)),
      pctB: Number((((pt.b - baseB) / baseB) * 100).toFixed(2)),
    }));
  }, [resA, resB, timeframe]);

  const agentRows: { key: keyof AnalysisResult['final_decision']; label: string }[] = [
    { key: 'quant_analysis', label: 'Quant Agent' },
    { key: 'fundamental_analysis', label: 'Fundamental Agent' },
    { key: 'sentiment_analysis', label: 'Sentiment Agent' },
    { key: 'risk_analysis', label: 'Risk Agent' },
  ];

  return (
    <AppShell>
      <div className="t-container">
        <div className="t-card cmp-header-card">
          <div>
            <div className="t-label">Head-to-Head Multi-Agent Evaluation</div>
            <h1 className="cmp-title">Compare Equities</h1>
          </div>
          <div className="cmp-form">
            <input
              type="text"
              className="cmp-input"
              value={symA}
              onChange={(e) => setSymA(e.target.value)}
              placeholder="Ticker A (e.g. AAPL)"
            />
            <span className="cmp-vs">VS</span>
            <input
              type="text"
              className="cmp-input"
              value={symB}
              onChange={(e) => setSymB(e.target.value)}
              placeholder="Ticker B (e.g. NVDA)"
            />
            <button
              type="button"
              className="term-analyze-btn"
              onClick={() => runCompare()}
              disabled={loading}
            >
              {loading ? 'Comparing…' : '⚖️ Run Comparison'}
            </button>
          </div>
          <div className="cmp-presets">
            <span>Presets:</span>
            <button type="button" className="term-pick-chip" onClick={() => { setSymA('AAPL'); setSymB('NVDA'); runCompare('AAPL', 'NVDA'); }}>
              AAPL vs NVDA
            </button>
            <button type="button" className="term-pick-chip" onClick={() => { setSymA('RELIANCE.NS'); setSymB('TCS.NS'); runCompare('RELIANCE.NS', 'TCS.NS'); }}>
              RELIANCE.NS vs TCS.NS
            </button>
            <button type="button" className="term-pick-chip" onClick={() => { setSymA('AMZN'); setSymB('TSLA'); runCompare('AMZN', 'TSLA'); }}>
              AMZN vs TSLA
            </button>
          </div>
        </div>

        {error && <div className="term-error-box">⚠️ {error}</div>}

        {loading && (
          <div className="t-card term-loading-banner">
            <div className="term-spinner" />
            <div>
              <strong>Running 10 Parallel Agent Evaluations…</strong>
              <p>Comparing {symA.toUpperCase()} and {symB.toUpperCase()} across technicals, fundamentals, FinBERT sentiment, and tail risk.</p>
            </div>
          </div>
        )}

        {resA && resB && !loading && (
          <div className="cmp-results">
            {/* Side-by-side Consensus Cards */}
            <div className="cmp-two-col">
              {[resA, resB].map((res, idx) => {
                const sig = res.final_decision.final_signal?.toUpperCase() || 'HOLD';
                const conf = Math.round(res.final_decision.confidence_score * 100);
                return (
                  <div key={res.resolved_symbol + idx} className="t-card cmp-verdict-card">
                    <div className="cmp-verdict-top">
                      <div>
                        <span className="t-label">{idx === 0 ? 'Equity A' : 'Equity B'}</span>
                        <h2>{res.resolved_symbol}</h2>
                      </div>
                      <span className={`signal-pill ${sig.toLowerCase()}`}>{sig} · {conf}%</span>
                    </div>
                    <p className="cmp-verdict-summary">{res.final_decision.reasoning}</p>
                    <Link to={`/analyze?symbol=${encodeURIComponent(res.resolved_symbol)}`} className="term-ghost-btn">
                      Open Full Terminal →
                    </Link>
                  </div>
                );
              })}
            </div>

            {/* Normalized Performance Chart */}
            {chartData.length > 1 && (
              <div className="t-card cmp-chart-card">
                <div className="cmp-chart-top">
                  <div>
                    <div className="t-label">Normalized % Return Comparison</div>
                    <h3>{resA.resolved_symbol} vs {resB.resolved_symbol}</h3>
                  </div>
                  <div className="term-btn-group">
                    {(['1M', '3M', '6M', '1Y'] as Timeframe[]).map((tf) => (
                      <button
                        key={tf}
                        type="button"
                        className={`term-ctrl-btn ${timeframe === tf ? 'active' : ''}`}
                        onClick={() => setTimeframe(tf)}
                      >
                        {tf}
                      </button>
                    ))}
                  </div>
                </div>
                <div style={{ width: '100%', height: 300 }}>
                  <ResponsiveContainer width="100%" height={300}>
                    <LineChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--t-grid)" vertical={false} />
                      <XAxis dataKey="date" tickFormatter={formatChartDate} minTickGap={28} tick={{ fill: 'var(--t-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis tickFormatter={(v) => `${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(0)}%`} tick={{ fill: 'var(--t-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <Tooltip
                        labelFormatter={(l) => formatChartDate(String(l))}
                        formatter={(val, name) => [`${Number(val) >= 0 ? '+' : ''}${Number(val).toFixed(2)}%`, name === 'pctA' ? resA.resolved_symbol : resB.resolved_symbol]}
                        contentStyle={{ background: 'var(--t-modal)', border: '1px solid var(--t-border)', borderRadius: 12, color: 'var(--t-ink)' }}
                      />
                      <Line type="monotone" dataKey="pctA" stroke="#00d4ff" strokeWidth={2.5} dot={false} />
                      <Line type="monotone" dataKey="pctB" stroke="#a78bfa" strokeWidth={2.5} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Metrics & Votes Matrix */}
            <div className="t-card cmp-table-card">
              <div className="t-label" style={{ marginBottom: 14 }}>Fundamentals, Technicals &amp; Agent Votes</div>
              <div className="cmp-table-wrap">
                <table className="cmp-table">
                  <thead>
                    <tr>
                      <th>Metric / Agent</th>
                      <th style={{ color: '#00d4ff' }}>{resA.resolved_symbol}</th>
                      <th style={{ color: '#a78bfa' }}>{resB.resolved_symbol}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Trailing P/E</td>
                      <td>{resA.fundamentals?.trailingPE?.toFixed(2) ?? '—'}</td>
                      <td>{resB.fundamentals?.trailingPE?.toFixed(2) ?? '—'}</td>
                    </tr>
                    <tr>
                      <td>Market Cap</td>
                      <td>{formatMarketCap(resA.fundamentals?.marketCap, resA.resolved_symbol.endsWith('.NS') ? '₹' : '$')}</td>
                      <td>{formatMarketCap(resB.fundamentals?.marketCap, resB.resolved_symbol.endsWith('.NS') ? '₹' : '$')}</td>
                    </tr>
                    <tr>
                      <td>Revenue Growth</td>
                      <td>{resA.fundamentals?.revenueGrowth != null ? `${(resA.fundamentals.revenueGrowth * 100).toFixed(1)}%` : '—'}</td>
                      <td>{resB.fundamentals?.revenueGrowth != null ? `${(resB.fundamentals.revenueGrowth * 100).toFixed(1)}%` : '—'}</td>
                    </tr>
                    <tr>
                      <td>RSI (14)</td>
                      <td>{resA.technical_indicators?.RSI_14?.toFixed(2) ?? '—'}</td>
                      <td>{resB.technical_indicators?.RSI_14?.toFixed(2) ?? '—'}</td>
                    </tr>
                    <tr>
                      <td>Annualized Volatility</td>
                      <td>{typeof resA.risk_metrics?.volatility_annualized === 'number' ? `${(resA.risk_metrics.volatility_annualized * 100).toFixed(1)}%` : '—'}</td>
                      <td>{typeof resB.risk_metrics?.volatility_annualized === 'number' ? `${(resB.risk_metrics.volatility_annualized * 100).toFixed(1)}%` : '—'}</td>
                    </tr>
                    {agentRows.map((row) => {
                      const vA = (resA.final_decision[row.key] as AgentAnalysis | undefined)?.signal ?? 'N/A';
                      const vB = (resB.final_decision[row.key] as AgentAnalysis | undefined)?.signal ?? 'N/A';
                      return (
                        <tr key={String(row.key)}>
                          <td>{row.label}</td>
                          <td><span className={`signal-pill ${vA.toLowerCase()}`}>{vA}</span></td>
                          <td><span className={`signal-pill ${vB.toLowerCase()}`}>{vB}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
