import { useState, useEffect, useRef, useCallback, useMemo, Fragment } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import AppShell from '../components/AppShell';
import AgentInspectorModal from '../components/AgentInspectorModal';
import { BacktestPanel, ConsensusChatBox, SectorPeersPanel } from '../components/ResearchExtras';
import {
  API_BASE,
  type AnalysisResult,
  type AgentAnalysis,
  type AgentKey,
  type CitedArticle,
  type FundamentalsData,
  type HistoryEntry,
  type PricePoint,
  type SymbolSuggestion,
  type TechnicalIndicatorsData,
  type TrendingStock,
} from '../types/investiq';
import {
  formatChartDate,
  formatMarketCap,
  getAnalysisHistory,
  getWatchlist,
  saveAnalysisToHistory,
  toggleWatchlistSymbol,
} from '../utils/storage';
import './AnalyzePage.css';

type Timeframe = '1M' | '3M' | '6M' | '1Y';

const TIMEFRAME_DAYS: Record<Timeframe, number> = {
  '1M': 22,
  '3M': 63,
  '6M': 126,
  '1Y': 260,
};

const AGENT_CARDS: { key: Exclude<AgentKey, 'meta_analysis'>; icon: string; name: string; sub: string; accent: string }[] = [
  { key: 'quant_analysis', icon: '📊', name: 'Quant Agent', sub: 'RSI · MACD · SMA', accent: '#00d4ff' },
  { key: 'fundamental_analysis', icon: '🔬', name: 'Fundamental Agent', sub: 'P/E · Growth · FCF', accent: '#a78bfa' },
  { key: 'sentiment_analysis', icon: '📰', name: 'Sentiment Agent', sub: 'FinBERT · News Feed', accent: '#f472b6' },
  { key: 'risk_analysis', icon: '⚠️', name: 'Risk Agent', sub: 'VaR · Vol · Drawdown', accent: '#fbbf24' },
];

const PIPELINE_STAGES = [
  { node: 'ingest', label: 'Ingesting Market Data' },
  { node: 'quant', label: 'Quant' },
  { node: 'fundamental', label: 'Fundamental' },
  { node: 'sentiment', label: 'Sentiment' },
  { node: 'risk', label: 'Risk' },
  { node: 'meta', label: 'Meta Consensus' },
];

function exportMarkdownBrief(result: AnalysisResult) {
  const sym = result.resolved_symbol || result.symbol;
  const sig = result.final_decision.final_signal?.toUpperCase() || 'HOLD';
  const conf = Math.round(result.final_decision.confidence_score * 100);
  const lines = [
    `# InvestIQ Research Brief: ${sym}`,
    `**Generated:** ${new Date().toLocaleString()}`,
    `**Meta-Agent Verdict:** ${sig} (${conf}% Confidence)`,
    '',
    '## Executive Consensus',
    result.final_decision.reasoning || '',
    '',
    '## Specialist Agent Signals',
    `- **Quant Agent:** ${result.final_decision.quant_analysis?.signal ?? 'N/A'} — ${result.final_decision.quant_analysis?.reasoning ?? ''}`,
    `- **Fundamental Agent:** ${result.final_decision.fundamental_analysis?.signal ?? 'N/A'} — ${result.final_decision.fundamental_analysis?.reasoning ?? ''}`,
    `- **Sentiment Agent:** ${result.final_decision.sentiment_analysis?.signal ?? 'N/A'} — ${result.final_decision.sentiment_analysis?.reasoning ?? ''}`,
    `- **Risk Agent:** ${result.final_decision.risk_analysis?.signal ?? 'N/A'} — ${result.final_decision.risk_analysis?.reasoning ?? ''}`,
    '',
    '---',
    '*Disclaimer: For informational and educational purposes only; not financial advice.*',
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sym}_InvestIQ_Brief.md`;
  a.click();
  URL.revokeObjectURL(url);
}

function FormattedReasoning({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <div className="consensus-memo">
      {parts.map((part, i) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return (
            <strong key={i} className="memo-heading">
              {part.slice(2, -2)}
            </strong>
          );
        }
        return <Fragment key={i}>{part}</Fragment>;
      })}
    </div>
  );
}

function Sparkline({ data, color }: { data: number[]; color: string }) {
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const width = 100;
  const height = 38;

  const pts = data.map((val, i) => ({
    x: (i / Math.max(data.length - 1, 1)) * width,
    y: height - ((val - min) / range) * height,
  }));

  let pathD = `M ${pts[0].x},${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cpX = (p0.x + p1.x) / 2;
    pathD += ` C ${cpX},${p0.y} ${cpX},${p1.y} ${p1.x},${p1.y}`;
  }

  const areaD = `${pathD} L ${width},${height} L 0,${height} Z`;
  const colorHash = color.replace(/[^a-zA-Z0-9]/g, '');

  return (
    <svg viewBox={`0 -4 ${width} ${height + 10}`} style={{ width: '100%', height: '100%', overflow: 'visible' }}>
      <defs>
        <linearGradient id={`grad-${colorHash}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <path d={areaD} fill={`url(#grad-${colorHash})`} />
      <path d={pathD} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function CompanyLogo({ symbol, logoUrl, name }: { symbol: string; logoUrl?: string; name: string }) {
  const [imgFailed, setImgFailed] = useState(false);
  const letters = symbol.replace(/\.(NS|BO)$/, '').slice(0, 2);

  if (logoUrl && !imgFailed) {
    return (
      <div className="suggestion-avatar">
        <img src={logoUrl} alt={name} onError={() => setImgFailed(true)} />
      </div>
    );
  }
  return <div className="suggestion-avatar fallback">{letters}</div>;
}

function StockTrendChart({
  data,
  symbol,
  benchmarkName = 'S&P 500',
}: {
  data: PricePoint[];
  symbol: string;
  benchmarkName?: string;
}) {
  const [timeframe, setTimeframe] = useState<Timeframe>('3M');
  const [showSma20, setShowSma20] = useState(true);
  const [showSma50, setShowSma50] = useState(false);
  const [showVolume, setShowVolume] = useState(true);
  const [showBenchmark, setShowBenchmark] = useState(false);

  const slicedData = useMemo(() => {
    if (!data || data.length === 0) return [];
    return data.slice(-TIMEFRAME_DAYS[timeframe]);
  }, [data, timeframe]);

  const hasBenchmark = useMemo(
    () => slicedData.some((d) => d.benchmark_close != null),
    [slicedData]
  );

  const chartData = useMemo(() => {
    if (!slicedData.length) return [];
    const baseStock = slicedData[0].close;
    const firstBench = slicedData.find((d) => d.benchmark_close != null)?.benchmark_close ?? null;

    return slicedData.map((d) => {
      const stockPct = baseStock > 0 ? Number((((d.close - baseStock) / baseStock) * 100).toFixed(2)) : 0;
      const benchPct =
        firstBench && d.benchmark_close != null
          ? Number((((d.benchmark_close - firstBench) / firstBench) * 100).toFixed(2))
          : null;
      return {
        ...d,
        displayStock: showBenchmark ? stockPct : d.close,
        displayBench: showBenchmark ? benchPct : null,
      };
    });
  }, [slicedData, showBenchmark]);

  if (!data || data.length < 2 || chartData.length < 2) return null;

  const isIndian = symbol.endsWith('.NS') || symbol.endsWith('.BO');
  const currency = isIndian ? '₹' : '$';
  const firstClose = slicedData[0].close;
  const lastClose = slicedData[slicedData.length - 1].close;
  const diff = lastClose - firstClose;
  const pctChange = firstClose > 0 ? (diff / firstClose) * 100 : 0;
  const isUp = diff >= 0;
  const strokeColor = isUp ? '#10b981' : '#f43f5e';
  const highPeriod = Math.max(...slicedData.map((d) => d.close));
  const lowPeriod = Math.min(...slicedData.map((d) => d.close));
  const maxVolume = Math.max(...slicedData.map((d) => d.volume ?? 0), 1);
  const gradId = `termGrad-${symbol.replace(/[^a-zA-Z0-9]/g, '')}`;

  return (
    <div className="t-card term-chart-card">
      <div className="term-chart-header">
        <div>
          <div className="t-label">Interactive Research Chart · {timeframe}</div>
          <div className="term-price-row">
            <span className="term-price">
              {currency}{lastClose.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className={`term-delta-pill ${isUp ? 'up' : 'down'}`}>
              {isUp ? '▲' : '▼'} {isUp ? '+' : ''}{pctChange.toFixed(2)}%
            </span>
          </div>
        </div>
        <div className="term-range-stats">
          <div><span>{timeframe} Low</span><strong>{currency}{lowPeriod.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></div>
          <div><span>{timeframe} High</span><strong>{currency}{highPeriod.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></div>
        </div>
      </div>

      <div className="term-chart-controls">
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

        <div className="term-btn-group">
          {!showBenchmark && (
            <>
              <button
                type="button"
                className={`term-ctrl-btn ${showSma20 ? 'active-cyan' : ''}`}
                onClick={() => setShowSma20((v) => !v)}
              >
                SMA 20
              </button>
              <button
                type="button"
                className={`term-ctrl-btn ${showSma50 ? 'active-purple' : ''}`}
                onClick={() => setShowSma50((v) => !v)}
              >
                SMA 50
              </button>
            </>
          )}
          <button
            type="button"
            className={`term-ctrl-btn ${showVolume ? 'active' : ''}`}
            onClick={() => setShowVolume((v) => !v)}
          >
            Volume
          </button>
          {hasBenchmark && (
            <button
              type="button"
              className={`term-ctrl-btn ${showBenchmark ? 'active-amber' : ''}`}
              onClick={() => setShowBenchmark((v) => !v)}
            >
              vs. {benchmarkName}
            </button>
          )}
        </div>
      </div>

      <div className="term-chart-wrap">
        <ResponsiveContainer width="100%" height={310}>
          <ComposedChart data={chartData} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={strokeColor} stopOpacity={0.28} />
                <stop offset="100%" stopColor={strokeColor} stopOpacity={0.0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--t-grid)" vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={formatChartDate}
              minTickGap={28}
              tick={{ fill: 'var(--t-muted)', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              yAxisId="price"
              domain={['auto', 'auto']}
              width={66}
              tickFormatter={(v) =>
                showBenchmark
                  ? `${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(1)}%`
                  : `${currency}${Number(v).toLocaleString()}`
              }
              tick={{ fill: 'var(--t-muted)', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            {showVolume && (
              <YAxis yAxisId="volume" orientation="right" domain={[0, maxVolume * 4]} hide />
            )}
            <Tooltip
              labelFormatter={(label) => formatChartDate(String(label))}
              formatter={(value, name) => {
                const num = Number(value);
                if (name === 'volume') return [num.toLocaleString(), 'Volume'];
                if (showBenchmark) {
                  const label = name === 'displayBench' ? benchmarkName : symbol;
                  return [`${num >= 0 ? '+' : ''}${num.toFixed(2)}%`, label];
                }
                const labelMap: Record<string, string> = {
                  displayStock: 'Close',
                  sma20: 'SMA 20',
                  sma50: 'SMA 50',
                };
                return [
                  `${currency}${num.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
                  labelMap[String(name)] ?? String(name),
                ];
              }}
              contentStyle={{
                background: 'var(--t-modal)',
                border: '1px solid var(--t-border)',
                borderRadius: 12,
                boxShadow: 'var(--t-shadow)',
                color: 'var(--t-ink)',
                fontSize: '0.84rem',
              }}
            />
            {showVolume && (
              <Bar
                yAxisId="volume"
                dataKey="volume"
                fill="rgba(148, 163, 184, 0.16)"
                radius={[2, 2, 0, 0]}
                isAnimationActive={false}
              />
            )}
            <Area
              yAxisId="price"
              type="monotone"
              dataKey="displayStock"
              stroke={strokeColor}
              strokeWidth={2.4}
              fill={`url(#${gradId})`}
              dot={false}
              activeDot={{ r: 5, fill: strokeColor, stroke: '#0c1220', strokeWidth: 2 }}
            />
            {!showBenchmark && showSma20 && (
              <Line yAxisId="price" type="monotone" dataKey="sma20" stroke="#00d4ff" strokeWidth={1.7} dot={false} connectNulls />
            )}
            {!showBenchmark && showSma50 && (
              <Line yAxisId="price" type="monotone" dataKey="sma50" stroke="#a78bfa" strokeWidth={1.7} strokeDasharray="4 3" dot={false} connectNulls />
            )}
            {showBenchmark && hasBenchmark && (
              <Line yAxisId="price" type="monotone" dataKey="displayBench" stroke="#fbbf24" strokeWidth={2} strokeDasharray="5 3" dot={false} connectNulls />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function SidebarKpis({
  fundamentals,
  technicals,
  riskMetrics,
  sentimentScores,
  symbol,
}: {
  fundamentals?: FundamentalsData;
  technicals?: TechnicalIndicatorsData;
  riskMetrics?: Record<string, number | string>;
  sentimentScores?: Record<string, number | string>;
  symbol: string;
}) {
  const isIndian = symbol.endsWith('.NS') || symbol.endsWith('.BO');
  const currency = isIndian ? '₹' : '$';
  const currentPrice = fundamentals?.currentPrice;
  const targetPrice = fundamentals?.targetMeanPrice;
  const upsidePct =
    currentPrice && targetPrice && currentPrice > 0
      ? ((targetPrice - currentPrice) / currentPrice) * 100
      : null;
  const rsi = technicals?.RSI_14;
  const rsiTag = rsi == null ? null : rsi < 30 ? 'Oversold' : rsi > 70 ? 'Overbought' : 'Neutral';

  return (
    <div className="term-sidebar-stack">
      {fundamentals && (
        <div className="t-card term-kpi-card">
          <div className="term-kpi-head">
            <span className="t-label">Fundamentals</span>
            {fundamentals.recommendationKey && (
              <span className={`signal-pill ${
                fundamentals.recommendationKey.includes('buy') ? 'buy' :
                fundamentals.recommendationKey.includes('sell') ? 'sell' : 'hold'
              }`}>
                {fundamentals.recommendationKey.replace(/_/g, ' ').toUpperCase()}
                {fundamentals.numberOfAnalystOpinions ? ` (${fundamentals.numberOfAnalystOpinions})` : ''}
              </span>
            )}
          </div>
          <div className="term-kpi-grid">
            <div className="term-kpi-cell">
              <span>P/E (TTM)</span>
              <strong>{fundamentals.trailingPE != null ? fundamentals.trailingPE.toFixed(2) : '—'}</strong>
            </div>
            <div className="term-kpi-cell">
              <span>Market Cap</span>
              <strong>{formatMarketCap(fundamentals.marketCap, currency)}</strong>
            </div>
            <div className="term-kpi-cell">
              <span>Rev. Growth</span>
              <strong style={{
                color: fundamentals.revenueGrowth != null
                  ? fundamentals.revenueGrowth >= 0 ? '#10b981' : '#f43f5e'
                  : 'var(--t-ink)'
              }}>
                {fundamentals.revenueGrowth != null
                  ? `${fundamentals.revenueGrowth >= 0 ? '+' : ''}${(fundamentals.revenueGrowth * 100).toFixed(1)}%`
                  : '—'}
              </strong>
            </div>
            {targetPrice != null ? (
              <div className="term-kpi-cell">
                <span>Target Price</span>
                <strong>
                  {`${currency}${targetPrice.toLocaleString(undefined, { maximumFractionDigits: 2 })}`}
                  {upsidePct != null && (
                    <em style={{ color: upsidePct >= 0 ? '#10b981' : '#f43f5e' }}>
                      {upsidePct >= 0 ? '+' : ''}{upsidePct.toFixed(1)}%
                    </em>
                  )}
                </strong>
              </div>
            ) : fundamentals.returnOnEquity != null ? (
              <div className="term-kpi-cell">
                <span>Return on Equity</span>
                <strong style={{ color: fundamentals.returnOnEquity >= 0 ? '#10b981' : '#f43f5e' }}>
                  {`${(fundamentals.returnOnEquity * 100).toFixed(1)}%`}
                </strong>
              </div>
            ) : (
              <div className="term-kpi-cell">
                <span>Profit Margin</span>
                <strong>
                  {fundamentals.profitMargins != null ? `${(fundamentals.profitMargins * 100).toFixed(1)}%` : '—'}
                </strong>
              </div>
            )}
          </div>
        </div>
      )}

      {technicals && (
        <div className="t-card term-kpi-card">
          <div className="term-kpi-head">
            <span className="t-label">Technicals</span>
            {technicals.signal && (
              <span className={`signal-pill ${technicals.signal.toLowerCase()}`}>{technicals.signal}</span>
            )}
          </div>
          <div className="term-kpi-grid">
            <div className="term-kpi-cell">
              <span>RSI (14)</span>
              <strong>{rsi != null ? rsi.toFixed(2) : '—'} {rsiTag && <em>{rsiTag}</em>}</strong>
            </div>
            <div className="term-kpi-cell">
              <span>MACD</span>
              <strong>
                {technicals.MACD != null ? technicals.MACD.toFixed(3) : '—'}
                {technicals.MACD_Signal != null && <em>Sig {technicals.MACD_Signal.toFixed(2)}</em>}
              </strong>
            </div>
            <div className="term-kpi-cell">
              <span>SMA 20</span>
              <strong>{technicals.SMA_20 != null ? `${currency}${technicals.SMA_20.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : '—'}</strong>
            </div>
            <div className="term-kpi-cell">
              <span>SMA 50</span>
              <strong>{technicals.SMA_50 != null ? `${currency}${technicals.SMA_50.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : '—'}</strong>
            </div>
          </div>
        </div>
      )}

      {riskMetrics && Object.keys(riskMetrics).length > 0 && (
        <div className="t-card term-kpi-card">
          <div className="term-kpi-head">
            <span className="t-label">Risk &amp; Tail Metrics</span>
          </div>
          <div className="term-kpi-grid">
            {Object.entries(riskMetrics).map(([k, v]) => (
              <div className="term-kpi-cell" key={k}>
                <span>{k.replace(/_/g, ' ')}</span>
                <strong>{typeof v === 'number' ? v.toFixed(3) : String(v)}</strong>
              </div>
            ))}
          </div>
        </div>
      )}

      {sentimentScores && Object.keys(sentimentScores).length > 0 && (
        <div className="t-card term-kpi-card">
          <div className="term-kpi-head">
            <span className="t-label">FinBERT Summary</span>
            <span className="signal-pill hold">{String(sentimentScores.overall_sentiment ?? 'NEUTRAL')}</span>
          </div>
          <div className="term-kpi-grid">
            <div className="term-kpi-cell">
              <span>Confidence</span>
              <strong>
                {typeof sentimentScores.confidence === 'number'
                  ? `${(sentimentScores.confidence * 100).toFixed(1)}%`
                  : '—'}
              </strong>
            </div>
            <div className="term-kpi-cell">
              <span>Pos / Neg / Neu</span>
              <strong>
                {String(sentimentScores.positive_count ?? 0)} / {String(sentimentScores.negative_count ?? 0)} / {String(sentimentScores.neutral_count ?? 0)}
              </strong>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CitedNewsPanel({ articles }: { articles?: CitedArticle[] }) {
  if (!articles || articles.length === 0) return null;

  return (
    <div className="term-news-section">
      <div className="term-news-header">
        <div className="t-label">Cited News &amp; Per-Article FinBERT Scores</div>
        <span className="term-cited-badge">✅ Cited sources ({articles.length})</span>
      </div>
      <div className="term-news-grid">
        {articles.map((art, idx) => {
          const label = (art.sentiment_label || 'NEUTRAL').toUpperCase();
          const pillCls = label === 'POSITIVE' ? 'pos' : label === 'NEGATIVE' ? 'neg' : 'neu';
          const pct = art.sentiment_score != null ? ` · ${Math.round(art.sentiment_score * 100)}%` : '';
          const Wrapper = art.url ? 'a' : 'div';
          const linkProps = art.url
            ? { href: art.url, target: '_blank', rel: 'noopener noreferrer' }
            : {};

          return (
            <Wrapper key={`${art.headline}-${idx}`} className="t-card term-news-card" {...linkProps}>
              <div className="term-news-main">
                <div className="term-news-headline">{art.headline}</div>
                <div className="term-news-meta">
                  <span>{art.source || 'Financial News'}</span>
                  {art.publication_time && (
                    <>
                      <span>•</span>
                      <span>{art.publication_time.slice(0, 16)}</span>
                    </>
                  )}
                  {art.url && <span className="term-news-arrow">↗</span>}
                </div>
              </div>
              <span className={`term-finbert-pill ${pillCls}`}>
                {label}{pct}
              </span>
            </Wrapper>
          );
        })}
      </div>
    </div>
  );
}

export default function AnalyzePage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [symbol, setSymbol] = useState(searchParams.get('symbol') || '');
  const [provider, setProvider] = useState('openai');
  const [apiKey, setApiKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState('');

  // Modal & Watchlist/History state
  const [inspectedAgent, setInspectedAgent] = useState<AgentKey | null>(null);
  const [watchlist, setWatchlist] = useState<string[]>(() => getWatchlist());
  const [history, setHistory] = useState<HistoryEntry[]>(() => getAnalysisHistory());
  const [completedStages, setCompletedStages] = useState<string[]>([]);

  // Risk profile & custom weights
  const [riskProfile, setRiskProfile] = useState<'conservative' | 'balanced' | 'aggressive'>('balanced');
  const [showWeights, setShowWeights] = useState(false);
  const [weights, setWeights] = useState({ quant: 25, fundamental: 25, sentiment: 25, risk: 25 });

  // Autocomplete
  const [suggestions, setSuggestions] = useState<SymbolSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const suggestionsRef = useRef<HTMLDivElement>(null);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Trending
  const [trending, setTrending] = useState<TrendingStock[]>([]);
  const [trendingLoading, setTrendingLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/trending`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data: TrendingStock[]) => {
        if (active && Array.isArray(data)) setTrending(data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setTrendingLoading(false);
      });
    return () => { active = false; };
  }, []);

  const fetchSuggestions = useCallback((query: string) => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    if (!query || query.trim().length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    searchDebounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`${API_BASE}/search?q=${encodeURIComponent(query.trim())}`);
        if (res.ok) {
          const data: SymbolSuggestion[] = await res.json();
          setSuggestions(data);
          setShowSuggestions(data.length > 0);
        }
      } catch {
        // ignore autocomplete errors
      }
    }, 280);
  }, []);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (suggestionsRef.current && !suggestionsRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleAnalyze = async (sym?: string) => {
    const target = (sym ?? symbol).trim();
    if (!target) return;
    setSymbol(target);
    setShowSuggestions(false);
    setSuggestions([]);
    setLoading(true);
    setError('');
    setResult(null);
    setCompletedStages([]);

    try {
      const response = await fetch(`${API_BASE}/analyze/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: target,
          provider,
          api_key: apiKey || undefined,
          risk_profile: riskProfile,
          agent_weights: showWeights ? weights : undefined,
        }),
      });
      if (!response.ok || !response.body) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.detail || 'Analysis failed. Please check the symbol and try again.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalData: AnalysisResult | null = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const evt of events) {
          const line = evt.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          const payload = JSON.parse(line.slice(6));
          if (payload.type === 'stage' && payload.node) {
            setCompletedStages((prev) =>
              prev.includes(payload.node) ? prev : [...prev, payload.node]
            );
          } else if (payload.type === 'error') {
            throw new Error(payload.detail || 'Analysis failed.');
          } else if (payload.type === 'complete' && payload.data) {
            finalData = payload.data as AnalysisResult;
          }
        }
      }

      if (!finalData) {
        throw new Error('Stream ended without a final consensus response.');
      }

      setResult(finalData);

      const resolved = finalData.resolved_symbol || target.toUpperCase();
      const isIndian = resolved.endsWith('.NS') || resolved.endsWith('.BO');
      const lastPrice = finalData.price_history?.[finalData.price_history.length - 1]?.close ?? finalData.fundamentals?.currentPrice ?? null;
      const updated = saveAnalysisToHistory({
        symbol: finalData.symbol,
        resolved_symbol: resolved,
        signal: finalData.final_decision.final_signal?.toUpperCase() || 'HOLD',
        confidence: finalData.final_decision.confidence_score,
        price: lastPrice,
        currency: isIndian ? '₹' : '$',
        timestamp: new Date().toISOString(),
      });
      setHistory(updated);
    } catch (err: any) {
      setError(err.message || 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const sym = searchParams.get('symbol');
    if (sym) handleAnalyze(sym);
  }, []);

  const resolvedSym = result?.resolved_symbol || result?.symbol || '';
  const isSaved = resolvedSym ? watchlist.includes(resolvedSym.toUpperCase()) : false;
  const signal = result?.final_decision?.final_signal?.toLowerCase() ?? 'hold';
  const QUICK_PICKS = ['RELIANCE.NS', 'TCS.NS', 'AAPL', 'NVDA', 'AMZN'];

  return (
    <AppShell>
      <div className="t-container">
        {/* Command / Search Header */}
        <div className="t-card term-command-bar">
          <div className="term-command-top">
            <div>
              <div className="t-label">Autonomous Multi-Agent Equity Terminal</div>
              <h1 className="term-page-title">Stock Consensus &amp; Research</h1>
            </div>
            <div className="term-command-links">
              <Link to="/agents" className="term-ghost-btn">🧠 View LangGraph DAG</Link>
              <Link to="/compare" className="term-ghost-btn">⚖️ Compare Stocks</Link>
            </div>
          </div>

          <div className="term-search-row" ref={suggestionsRef}>
            <div className="term-input-wrap">
              <input
                type="text"
                className="term-search-input"
                placeholder="Search company or ticker (e.g. AAPL, NVDA, RELIANCE.NS, TCS.NS)..."
                value={symbol}
                onChange={(e) => {
                  setSymbol(e.target.value);
                  fetchSuggestions(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setShowSuggestions(false);
                    handleAnalyze();
                  } else if (e.key === 'Escape') {
                    setShowSuggestions(false);
                  }
                }}
                onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
                disabled={loading}
                autoComplete="off"
              />
              {showSuggestions && suggestions.length > 0 && (
                <div className="term-suggestions">
                  {suggestions.map((s) => (
                    <div
                      key={s.symbol}
                      className="term-suggestion-item"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setSymbol(s.symbol);
                        setShowSuggestions(false);
                        handleAnalyze(s.symbol);
                      }}
                    >
                      <CompanyLogo symbol={s.symbol} logoUrl={s.logo_url} name={s.name} />
                      <div className="term-suggestion-info">
                        <strong>{s.symbol}</strong>
                        <span>{s.name}</span>
                      </div>
                      <span className="term-suggestion-exch">{s.exchange}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <select
              className="term-select"
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
            >
              <option value="openai">OpenAI</option>
              <option value="anthropic">Anthropic</option>
              <option value="gemini">Gemini</option>
              <option value="groq">Groq</option>
            </select>

            <input
              type="password"
              className="term-key-input"
              placeholder="Custom API Key (optional)"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />

            <button
              type="button"
              className="term-analyze-btn"
              onClick={() => handleAnalyze()}
              disabled={loading || !symbol.trim()}
            >
              {loading ? 'Deliberating…' : '⚡ Analyze'}
            </button>
          </div>

          <div className="term-quick-picks">
            <span>Quick picks:</span>
            {QUICK_PICKS.map((q) => (
              <button key={q} type="button" className="term-pick-chip" onClick={() => handleAnalyze(q)}>
                {q}
              </button>
            ))}
            <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span>Profile:</span>
              {(['conservative', 'balanced', 'aggressive'] as const).map((rp) => (
                <button
                  key={rp}
                  type="button"
                  className={`term-ctrl-btn ${riskProfile === rp ? 'active' : ''}`}
                  onClick={() => setRiskProfile(rp)}
                >
                  {rp.charAt(0).toUpperCase() + rp.slice(1)}
                </button>
              ))}
              <button
                type="button"
                className={`term-ctrl-btn ${showWeights ? 'active-cyan' : ''}`}
                onClick={() => setShowWeights((v) => !v)}
              >
                ⚙ Agent Weights
              </button>
            </span>
          </div>

          {showWeights && (
            <div className="weights-drawer">
              {(['quant', 'fundamental', 'sentiment', 'risk'] as const).map((k) => (
                <label key={k} className="weight-slider-item">
                  <span>{k.charAt(0).toUpperCase() + k.slice(1)}: <strong>{weights[k]}%</strong></span>
                  <input
                    type="range"
                    min={5}
                    max={60}
                    step={5}
                    value={weights[k]}
                    onChange={(e) => setWeights((prev) => ({ ...prev, [k]: Number(e.target.value) }))}
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        {/* Error */}
        {error && (
          <div className="term-error-box">
            <span>⚠️</span>
            <span>{error}</span>
          </div>
        )}

        {/* Loading State with Live SSE Stage Progress */}
        {loading && (
          <div className="term-loading-grid">
            <div className="t-card term-loading-banner" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <div className="term-spinner" />
                <div>
                  <strong>5 Agents Deliberating on {symbol.toUpperCase()}…</strong>
                  <p>Streaming live LangGraph node updates as each specialist completes.</p>
                </div>
              </div>
              <div className="sse-stepper">
                {PIPELINE_STAGES.map((st) => {
                  const done = completedStages.includes(st.node);
                  return (
                    <div key={st.node} className={`sse-step ${done ? 'done' : 'pending'}`}>
                      <span>{done ? '✓' : '○'}</span>
                      <span>{st.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="term-skeleton-row">
              <div className="t-card term-skel-box" style={{ height: 340 }} />
              <div className="t-card term-skel-box" style={{ height: 340 }} />
            </div>
          </div>
        )}

        {/* Results Dashboard */}
        {result && !loading && (
          <div className="term-dashboard">
            {/* Ticker Action Header */}
            <div className="t-card term-ticker-banner">
              <div className="term-ticker-left">
                <div className="term-ticker-title">
                  <h2>{resolvedSym}</h2>
                  {result.resolved_symbol && result.resolved_symbol !== result.symbol.toUpperCase() && (
                    <span className="term-resolved-badge">from &ldquo;{result.symbol}&rdquo;</span>
                  )}
                  {result.cached && <span className="term-cached-badge">⚡ CACHED (15m TTL)</span>}
                  {result.is_demo_mode && <span className="term-demo-badge">DEMO NEWS</span>}
                </div>
                <div className="term-ticker-votes">
                  {AGENT_CARDS.map((a) => {
                    const vote = (result.final_decision[a.key] as AgentAnalysis | undefined)?.signal ?? 'N/A';
                    return (
                      <button
                        key={a.key}
                        type="button"
                        className="term-mini-vote"
                        onClick={() => setInspectedAgent(a.key)}
                        title={`Click to inspect ${a.name}`}
                      >
                        <span>{a.icon} {a.name.replace(' Agent', '')}</span>
                        <strong className={`vote-${vote.toLowerCase()}`}>{vote}</strong>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="term-ticker-actions">
                <button
                  type="button"
                  className={`term-action-btn ${isSaved ? 'saved' : ''}`}
                  onClick={() => setWatchlist(toggleWatchlistSymbol(resolvedSym))}
                >
                  {isSaved ? '★ Watchlisted' : '☆ Add Watchlist'}
                </button>
                <button
                  type="button"
                  className="term-action-btn"
                  onClick={() => navigate(`/compare?a=${encodeURIComponent(resolvedSym)}`)}
                >
                  ⚖️ Compare
                </button>
                <button
                  type="button"
                  className="term-action-btn"
                  onClick={() => exportMarkdownBrief(result)}
                >
                  ⬇ Export MD
                </button>
                <button
                  type="button"
                  className="term-action-btn"
                  onClick={() => window.print()}
                >
                  🖨 Print / PDF
                </button>
                <button
                  type="button"
                  className="term-action-btn"
                  onClick={() => setInspectedAgent('meta_analysis')}
                >
                  🧠 Inspect Meta
                </button>
              </div>
            </div>

            {/* 2-Column Main Workspace */}
            <div className="term-workspace-grid">
              <div className="term-main-col">
                {result.price_history && result.price_history.length > 1 && (
                  <StockTrendChart
                    data={result.price_history}
                    symbol={resolvedSym}
                    benchmarkName={result.benchmark_name || 'S&P 500'}
                  />
                )}

                {/* Meta-Agent Consensus Card */}
                <div className="t-card term-consensus-card">
                  <div className="term-consensus-top">
                    <div>
                      <div className="t-label">Meta-Agent Consensus Verdict</div>
                      <div className="term-consensus-verdict-row">
                        <span className={`term-verdict-text ${signal}`}>
                          {result.final_decision.final_signal?.toUpperCase()}
                        </span>
                        <span className="term-confidence-chip">
                          {Math.round(result.final_decision.confidence_score * 100)}% Confidence
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="term-inspect-link"
                      onClick={() => setInspectedAgent('meta_analysis')}
                    >
                      How Meta Decides →
                    </button>
                  </div>

                  <div className="term-conf-track">
                    <div
                      className="term-conf-fill"
                      style={{ width: `${Math.round(result.final_decision.confidence_score * 100)}%` }}
                    />
                  </div>

                  {result.final_decision.reasoning && (
                    <FormattedReasoning text={result.final_decision.reasoning} />
                  )}
                </div>

                {/* Clickable Specialist Agents */}
                <div className="term-agents-section">
                  <div className="term-agents-head">
                    <span className="t-label">Specialist Agent Reports</span>
                    <span className="term-click-hint">Click any agent card to inspect its pipeline, inputs &amp; formulas</span>
                  </div>
                  <div className="term-agents-grid">
                    {AGENT_CARDS.map((agent) => {
                      const data = result.final_decision[agent.key] as AgentAnalysis | undefined;
                      const sig = data?.signal?.toUpperCase() || 'N/A';
                      return (
                        <button
                          key={agent.key}
                          type="button"
                          className="t-card term-agent-card"
                          onClick={() => setInspectedAgent(agent.key)}
                        >
                          <div className="term-agent-top">
                            <div className="term-agent-id">
                              <span className="term-agent-icon" style={{ background: `${agent.accent}18`, borderColor: `${agent.accent}44` }}>
                                {agent.icon}
                              </span>
                              <div>
                                <div className="term-agent-name">{agent.name}</div>
                                <div className="term-agent-sub">{agent.sub}</div>
                              </div>
                            </div>
                            <span className={`signal-pill ${sig.toLowerCase()}`}>{sig}</span>
                          </div>
                          <p className="term-agent-reasoning">
                            {data?.reasoning ?? 'No detailed report from this agent.'}
                          </p>
                          <div className="term-agent-footer">
                            <span>Inspect architecture &amp; inputs</span>
                            <span style={{ color: agent.accent }}>→</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right Sidebar: Fundamentals, Technicals, Risk, Sentiment */}
              <div className="term-side-col">
                <SidebarKpis
                  fundamentals={result.fundamentals}
                  technicals={result.technical_indicators}
                  riskMetrics={result.risk_metrics}
                  sentimentScores={result.sentiment_scores}
                  symbol={resolvedSym}
                />
              </div>
            </div>

            {/* Full-width Cited News */}
            <CitedNewsPanel articles={result.cited_news} />

            {/* Strategy Backtest, Sector Peers & Ask the Consensus */}
            <BacktestPanel symbol={resolvedSym} />
            <SectorPeersPanel symbol={resolvedSym} />
            <ConsensusChatBox result={result} provider={provider} apiKey={apiKey} />
          </div>
        )}

        {/* Landing State: Live Trending + Recent Analyses */}
        {!result && !loading && !error && (
          <div className="term-landing-sections">
            <div>
              <div className="term-section-row">
                <div>
                  <div className="t-label">Live Market Pulse</div>
                  <h2 className="term-sub-heading">Trending Equities</h2>
                </div>
                <span className="term-live-tag">10m Cached · Yahoo Finance</span>
              </div>

              <div className="term-trending-grid">
                {trendingLoading
                  ? [1, 2, 3, 4].map((i) => (
                      <div key={i} className="t-card term-trending-skel" />
                    ))
                  : trending.map((stock) => (
                      <button
                        key={stock.symbol}
                        type="button"
                        className="t-card term-trending-card"
                        onClick={() => handleAnalyze(stock.symbol)}
                      >
                        <div className="term-trending-top">
                          <div>
                            <div className="term-trending-sym">{stock.symbol}</div>
                            <div className="term-trending-name">{stock.name}</div>
                          </div>
                          <div className="term-trending-price-col">
                            <div className="term-trending-price">
                              {stock.currency}{stock.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </div>
                            <div className={`term-trending-chg ${stock.up ? 'up' : 'down'}`}>
                              {stock.up ? '+' : ''}{stock.change_pct.toFixed(2)}%
                            </div>
                          </div>
                        </div>
                        <div className="term-trending-spark">
                          <Sparkline data={stock.data} color={stock.up ? '#10b981' : '#f43f5e'} />
                        </div>
                      </button>
                    ))}
              </div>
            </div>

            {history.length > 0 && (
              <div>
                <div className="term-section-row">
                  <div>
                    <div className="t-label">Session Memory</div>
                    <h2 className="term-sub-heading">Recent Analyses</h2>
                  </div>
                  <Link to="/watchlist" className="term-ghost-btn">View Watchlist &amp; History →</Link>
                </div>
                <div className="term-history-strip">
                  {history.slice(0, 6).map((h) => (
                    <button
                      key={h.resolved_symbol}
                      type="button"
                      className="t-card term-history-chip"
                      onClick={() => handleAnalyze(h.resolved_symbol)}
                    >
                      <span className="term-history-sym">{h.resolved_symbol}</span>
                      <span className={`signal-pill ${h.signal.toLowerCase()}`}>{h.signal}</span>
                      <span className="term-history-conf">{Math.round(h.confidence * 100)}%</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <AgentInspectorModal
        agentKey={inspectedAgent}
        result={result}
        onClose={() => setInspectedAgent(null)}
      />
    </AppShell>
  );
}
