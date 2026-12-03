import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { API_BASE, type AnalysisResult } from '../types/investiq';
import { formatChartDate, formatMarketCap } from '../utils/storage';
import './ResearchExtras.css';

interface BacktestResult {
  symbol: string;
  benchmark_name: string;
  total_return_pct: number;
  buy_hold_return_pct: number;
  sharpe_ratio: number;
  max_drawdown_pct: number;
  win_rate_pct: number;
  trades_count: number;
  equity_curve: {
    date: string;
    strategy_pct: number;
    buy_hold_pct: number;
    benchmark_pct?: number | null;
  }[];
}

interface PeerRow {
  symbol: string;
  is_target: boolean;
  currentPrice?: number | null;
  trailingPE?: number | null;
  marketCap?: number | null;
  revenueGrowth?: number | null;
  profitMargins?: number | null;
  returnOnEquity?: number | null;
}

interface PeersResponse {
  symbol: string;
  peers: PeerRow[];
  medians: {
    trailingPE?: number | null;
    revenueGrowth?: number | null;
    profitMargins?: number | null;
    returnOnEquity?: number | null;
  };
}

export function BacktestPanel({ symbol }: { symbol: string }) {
  const [data, setData] = useState<BacktestResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setData(null);
    setError('');
  }, [symbol]);

  const runBacktest = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/backtest?symbol=${encodeURIComponent(symbol)}&period=1y`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.detail || 'Backtest failed.');
      setData(json);
    } catch (err: any) {
      setError(err.message || 'Backtest failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="t-card extra-card">
      <div className="extra-header">
        <div>
          <div className="t-label">Historical Strategy Validation</div>
          <h3>1-Year Quant Signal Backtest</h3>
        </div>
        <button type="button" className="term-ghost-btn" onClick={runBacktest} disabled={loading}>
          {loading ? 'Simulating…' : data ? '↻ Re-run Backtest' : '▶ Run 1Y Backtest'}
        </button>
      </div>

      {error && <div className="term-error-box" style={{ marginTop: 12 }}>⚠️ {error}</div>}

      {!data && !loading && !error && (
        <p className="extra-muted">
          Simulate no-lookahead Quant signals (SMA 20/50 + MACD + RSI) over the past 12 months against Buy &amp; Hold and the market benchmark.
        </p>
      )}

      {data && (
        <div className="bt-body">
          <div className="bt-kpis">
            <div className="bt-kpi">
              <span>Strategy Return</span>
              <strong style={{ color: data.total_return_pct >= 0 ? '#10b981' : '#e11d48' }}>
                {data.total_return_pct >= 0 ? '+' : ''}{data.total_return_pct}%
              </strong>
            </div>
            <div className="bt-kpi">
              <span>Buy &amp; Hold</span>
              <strong>{data.buy_hold_return_pct >= 0 ? '+' : ''}{data.buy_hold_return_pct}%</strong>
            </div>
            <div className="bt-kpi">
              <span>Sharpe Ratio</span>
              <strong>{data.sharpe_ratio}</strong>
            </div>
            <div className="bt-kpi">
              <span>Win Rate</span>
              <strong>{data.win_rate_pct}%</strong>
            </div>
            <div className="bt-kpi">
              <span>Max Drawdown</span>
              <strong style={{ color: '#e11d48' }}>{data.max_drawdown_pct}%</strong>
            </div>
            <div className="bt-kpi">
              <span>Trades</span>
              <strong>{data.trades_count}</strong>
            </div>
          </div>

          <div style={{ width: '100%', height: 240, marginTop: 14 }}>
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={data.equity_curve} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--t-grid)" vertical={false} />
                <XAxis dataKey="date" tickFormatter={formatChartDate} minTickGap={28} tick={{ fill: 'var(--t-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => `${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(0)}%`} tick={{ fill: 'var(--t-muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  labelFormatter={(l) => formatChartDate(String(l))}
                  formatter={(v, name) => {
                    const labels: Record<string, string> = {
                      strategy_pct: 'Quant Strategy',
                      buy_hold_pct: 'Buy & Hold',
                      benchmark_pct: data.benchmark_name,
                    };
                    return [`${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(2)}%`, labels[String(name)] ?? String(name)];
                  }}
                  contentStyle={{ background: 'var(--t-modal)', border: '1px solid var(--t-border)', borderRadius: 12, color: 'var(--t-ink)' }}
                />
                <Line type="monotone" dataKey="strategy_pct" stroke="#10b981" strokeWidth={2.4} dot={false} />
                <Line type="monotone" dataKey="buy_hold_pct" stroke="#00d4ff" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="benchmark_pct" stroke="#f59e0b" strokeWidth={1.7} strokeDasharray="4 3" dot={false} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}

export function SectorPeersPanel({ symbol }: { symbol: string }) {
  const [data, setData] = useState<PeersResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setData(null);
  }, [symbol]);

  const loadPeers = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/peers?symbol=${encodeURIComponent(symbol)}`);
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  };

  const isIndian = symbol.endsWith('.NS') || symbol.endsWith('.BO');
  const currency = isIndian ? '₹' : '$';

  return (
    <div className="t-card extra-card">
      <div className="extra-header">
        <div>
          <div className="t-label">Relative Valuation</div>
          <h3>Sector Peer Benchmarking</h3>
        </div>
        <button type="button" className="term-ghost-btn" onClick={loadPeers} disabled={loading}>
          {loading ? 'Fetching Peers…' : data ? '↻ Refresh Peers' : '🏢 Compare Sector Peers'}
        </button>
      </div>

      {!data && !loading && (
        <p className="extra-muted">
          Compare {symbol} valuation multiples, growth, margins, and ROE against its top 3 sector peers and peer median.
        </p>
      )}

      {data && data.peers.length > 0 && (
        <div className="cmp-table-wrap" style={{ marginTop: 14 }}>
          <table className="cmp-table">
            <thead>
              <tr>
                <th>Ticker</th>
                <th>Trailing P/E</th>
                <th>Market Cap</th>
                <th>Rev Growth</th>
                <th>Profit Margin</th>
                <th>ROE</th>
              </tr>
            </thead>
            <tbody>
              {data.peers.map((p) => (
                <tr key={p.symbol} className={p.is_target ? 'peer-target-row' : ''}>
                  <td>
                    <strong>{p.symbol}</strong>
                    {p.is_target && <span className="peer-badge">TARGET</span>}
                  </td>
                  <td>{p.trailingPE != null ? p.trailingPE.toFixed(2) : '—'}</td>
                  <td>{formatMarketCap(p.marketCap, currency)}</td>
                  <td>{p.revenueGrowth != null ? `${(p.revenueGrowth * 100).toFixed(1)}%` : '—'}</td>
                  <td>{p.profitMargins != null ? `${(p.profitMargins * 100).toFixed(1)}%` : '—'}</td>
                  <td>{p.returnOnEquity != null ? `${(p.returnOnEquity * 100).toFixed(1)}%` : '—'}</td>
                </tr>
              ))}
              <tr className="peer-median-row">
                <td><strong>Peer Median</strong></td>
                <td>{data.medians.trailingPE != null ? data.medians.trailingPE.toFixed(2) : '—'}</td>
                <td>—</td>
                <td>{data.medians.revenueGrowth != null ? `${(data.medians.revenueGrowth * 100).toFixed(1)}%` : '—'}</td>
                <td>{data.medians.profitMargins != null ? `${(data.medians.profitMargins * 100).toFixed(1)}%` : '—'}</td>
                <td>{data.medians.returnOnEquity != null ? `${(data.medians.returnOnEquity * 100).toFixed(1)}%` : '—'}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function ConsensusChatBox({
  result,
  provider,
  apiKey,
}: {
  result: AnalysisResult;
  provider: string;
  apiKey: string;
}) {
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; text: string }[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setMessages([]);
    setQuestion('');
  }, [result.resolved_symbol]);

  const sendQuestion = async (qText?: string) => {
    const q = (qText ?? question).trim();
    if (!q || loading) return;
    setQuestion('');
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: result.resolved_symbol || result.symbol,
          question: q,
          provider,
          api_key: apiKey || undefined,
          context: {
            final_decision: result.final_decision,
            fundamentals: result.fundamentals,
            technical_indicators: result.technical_indicators,
            risk_metrics: result.risk_metrics,
            sentiment_scores: result.sentiment_scores,
          },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.detail || 'Chat failed.');
      setMessages((prev) => [...prev, { role: 'assistant', text: json.answer }]);
    } catch (err: any) {
      setMessages((prev) => [...prev, { role: 'assistant', text: `⚠️ ${err.message || 'Unable to answer right now.'}` }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="t-card extra-card">
      <div className="extra-header">
        <div>
          <div className="t-label">Interactive Research Q&amp;A</div>
          <h3>Ask the Consensus</h3>
        </div>
      </div>

      <div className="chat-suggestions">
        {[
          'Why did the agents agree or disagree?',
          'What is the biggest downside risk here?',
          'Is the current valuation stretched?',
        ].map((q) => (
          <button key={q} type="button" className="term-pick-chip" onClick={() => sendQuestion(q)}>
            {q}
          </button>
        ))}
      </div>

      {messages.length > 0 && (
        <div className="chat-thread">
          {messages.map((m, i) => (
            <div key={i} className={`chat-msg ${m.role}`}>
              <span>{m.role === 'user' ? 'You' : 'InvestIQ'}</span>
              <p>{m.text}</p>
            </div>
          ))}
        </div>
      )}

      <div className="chat-input-row">
        <input
          type="text"
          className="term-search-input"
          placeholder={`Ask a follow-up about ${result.resolved_symbol}…`}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && sendQuestion()}
          disabled={loading}
        />
        <button type="button" className="term-analyze-btn" onClick={() => sendQuestion()} disabled={loading || !question.trim()}>
          {loading ? 'Thinking…' : 'Ask'}
        </button>
      </div>
    </div>
  );
}
