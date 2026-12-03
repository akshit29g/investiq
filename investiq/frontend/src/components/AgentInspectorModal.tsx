import { useEffect, useState } from 'react';
import type { AnalysisResult, AgentKey } from '../types/investiq';
import './AgentInspectorModal.css';

interface AgentBlueprint {
  key: AgentKey;
  nodeName: string;
  title: string;
  icon: string;
  accent: string;
  role: string;
  dataSources: string[];
  pipelineSteps: { step: string; detail: string }[];
  formulaNote: string;
}

export const AGENT_BLUEPRINTS: Record<AgentKey, AgentBlueprint> = {
  quant_analysis: {
    key: 'quant_analysis',
    nodeName: 'Quant Node',
    title: 'Quantitative Technical Agent',
    icon: '📊',
    accent: '#00d4ff',
    role: 'Evaluates price momentum, trend crossovers, and overbought/oversold regimes from 1-year daily OHLCV candles.',
    dataSources: ['yfinance 1Y Daily OHLCV', 'QuantitativeEngine (Wilder RSI, EMA/SMA, MACD)'],
    pipelineSteps: [
      { step: '1. Moving Averages', detail: 'Computes 20-day & 50-day SMA and 20-day EMA to detect golden/death cross trend structure.' },
      { step: '2. Wilder RSI (14)', detail: 'Uses Wilder exponential smoothing; flags < 30 as oversold (bullish) and > 70 as overbought (bearish).' },
      { step: '3. MACD (12, 26, 9)', detail: 'Compares MACD line against 9-day EMA signal line for momentum shifts.' },
      { step: '4. LLM Synthesis', detail: 'Combines bullish/bearish indicator counts with recent price context into a structured BUY / HOLD / SELL thesis.' },
    ],
    formulaNote: 'RSI = 100 − 100 / (1 + AvgGain / AvgLoss) · MACD = EMA(12) − EMA(26)',
  },
  fundamental_analysis: {
    key: 'fundamental_analysis',
    nodeName: 'Fundamental Node',
    title: 'Fundamental Valuation Agent',
    icon: '🔬',
    accent: '#a78bfa',
    role: 'Assesses intrinsic valuation multiples, growth durability, profitability, balance-sheet leverage, and Wall Street consensus targets.',
    dataSources: ['yfinance Ticker.info', 'Analyst Consensus & Target Mean Price'],
    pipelineSteps: [
      { step: '1. Valuation Multiples', detail: 'Inspects Trailing P/E, Forward P/E, and Price-to-Book against growth expectations.' },
      { step: '2. Growth & Margins', detail: 'Evaluates YoY Revenue Growth, Earnings Growth, Operating Margins, Profit Margins, and ROE.' },
      { step: '3. Balance Sheet Health', detail: 'Checks Free Cash Flow generation and Debt-to-Equity leverage resilience.' },
      { step: '4. Target Gap Analysis', detail: 'Compares current market price to Wall Street mean target price and analyst opinion count.' },
    ],
    formulaNote: 'Implied Upside = (Target Mean Price − Current Price) / Current Price',
  },
  sentiment_analysis: {
    key: 'sentiment_analysis',
    nodeName: 'Sentiment Node',
    title: 'FinBERT News Sentiment Agent',
    icon: '📰',
    accent: '#f472b6',
    role: 'Ingests live financial headlines and runs ProsusAI/finbert transformer inference on each article to quantify market narrative.',
    dataSources: ['Yahoo Finance RSS', 'Google News RSS (US/IN)', 'DuckDuckGo News', 'ProsusAI/finbert'],
    pipelineSteps: [
      { step: '1. Multi-Source Ingestion', detail: 'Fetches up to 10 recent headlines & summaries concurrently from Yahoo Finance, Google News, or DDGS.' },
      { step: '2. FinBERT Scoring', detail: 'Runs ProsusAI/finbert sequence classification on each article to output POSITIVE / NEUTRAL / NEGATIVE + confidence.' },
      { step: '3. Aggregate Polarity', detail: 'Counts sentiment distribution and computes mean confidence across all scored headlines.' },
      { step: '4. Narrative Reasoning', detail: 'Evaluates whether news flow represents a directional catalyst or balanced/neutral coverage.' },
    ],
    formulaNote: 'Aggregate Confidence = (1 / N) Σ FinBERT_score(article_i)',
  },
  risk_analysis: {
    key: 'risk_analysis',
    nodeName: 'Risk Node',
    title: 'Portfolio Risk & Tail-Loss Agent',
    icon: '⚠️',
    accent: '#fbbf24',
    role: 'Quantifies downside tail risk, volatility regime, and worst-case historical drawdown to gate overly aggressive positions.',
    dataSources: ['1-Year Daily Returns Series', 'RiskEngine (Volatility, VaR, Drawdown)'],
    pipelineSteps: [
      { step: '1. Annualized Volatility', detail: 'Computes daily return standard deviation scaled by √252 trading days.' },
      { step: '2. Historical VaR (95%)', detail: 'Finds the 5th percentile worst single-day return observed over the trailing year.' },
      { step: '3. Parametric VaR (95%)', detail: 'Estimates 1-day 95% tail loss assuming a normal return distribution (μ − 1.645σ).' },
      { step: '4. Maximum Drawdown', detail: 'Measures peak-to-trough decline over the 1Y window to assess capital preservation risk.' },
    ],
    formulaNote: 'Annual Vol = σ_daily × √252 · MaxDD = min((P_t − Peak_t) / Peak_t)',
  },
  meta_analysis: {
    key: 'meta_analysis',
    nodeName: 'Meta-Consensus Node',
    title: 'Meta-Consensus Moderator',
    icon: '🧠',
    accent: '#10b981',
    role: 'Synthesizes all four independent specialist reports, resolves conflicts, and outputs a risk-weighted final verdict with confidence score.',
    dataSources: ['quant_agent output', 'fundamental_agent output', 'sentiment_agent output', 'risk_agent output'],
    pipelineSteps: [
      { step: '1. Fan-In Synchronization', detail: 'Waits for all 4 parallel LangGraph specialist nodes to complete independent deliberation.' },
      { step: '2. Cross-Pillar Conflict Check', detail: 'Identifies divergences (e.g., bullish technicals vs. stretched valuation or high drawdown).' },
      { step: '3. Conviction Calibration', detail: 'Assigns a 0.0–1.0 confidence score reflecting agreement strength across pillars.' },
      { step: '4. Final Consensus Memo', detail: 'Produces the final BUY / HOLD / SELL recommendation with transparent pillar-by-pillar attribution.' },
    ],
    formulaNote: 'LangGraph Join: [Quant, Fundamental, Sentiment, Risk] → Meta Consensus → Final Verdict',
  },
};

interface Props {
  agentKey: AgentKey | null;
  result?: AnalysisResult | null;
  onClose: () => void;
}

export default function AgentInspectorModal({ agentKey, result, onClose }: Props) {
  const [activeTab, setActiveTab] = useState<'pipeline' | 'inputs' | 'output'>('pipeline');

  useEffect(() => {
    setActiveTab('pipeline');
  }, [agentKey]);

  useEffect(() => {
    if (!agentKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [agentKey, onClose]);

  if (!agentKey) return null;
  const bp = AGENT_BLUEPRINTS[agentKey];
  const isIndian = result?.resolved_symbol?.endsWith('.NS') || result?.resolved_symbol?.endsWith('.BO');
  const currency = isIndian ? '₹' : '$';

  const agentOutput =
    agentKey === 'meta_analysis'
      ? result
        ? {
            signal: result.final_decision.final_signal,
            reasoning: result.final_decision.reasoning,
          }
        : undefined
      : result?.final_decision?.[agentKey];

  const renderLiveInputs = () => {
    if (!result) {
      return (
        <div className="inspector-empty">
          Run a stock analysis on the Terminal page to inspect live inputs for this agent.
        </div>
      );
    }

    if (agentKey === 'quant_analysis') {
      const t = result.technical_indicators;
      return (
        <div className="inspector-kv-grid">
          <div className="inspector-kv"><span>RSI (14)</span><strong>{t?.RSI_14 ?? '—'}</strong></div>
          <div className="inspector-kv"><span>MACD</span><strong>{t?.MACD ?? '—'}</strong></div>
          <div className="inspector-kv"><span>MACD Signal</span><strong>{t?.MACD_Signal ?? '—'}</strong></div>
          <div className="inspector-kv"><span>SMA 20</span><strong>{t?.SMA_20 != null ? `${currency}${t.SMA_20}` : '—'}</strong></div>
          <div className="inspector-kv"><span>SMA 50</span><strong>{t?.SMA_50 != null ? `${currency}${t.SMA_50}` : '—'}</strong></div>
          <div className="inspector-kv"><span>Engine Signal</span><strong>{t?.signal ?? '—'}</strong></div>
        </div>
      );
    }

    if (agentKey === 'fundamental_analysis') {
      const f = result.fundamentals;
      return (
        <div className="inspector-kv-grid">
          <div className="inspector-kv"><span>Trailing P/E</span><strong>{f?.trailingPE?.toFixed(2) ?? '—'}</strong></div>
          <div className="inspector-kv"><span>Forward P/E</span><strong>{f?.forwardPE?.toFixed(2) ?? '—'}</strong></div>
          <div className="inspector-kv"><span>Revenue Growth</span><strong>{f?.revenueGrowth != null ? `${(f.revenueGrowth * 100).toFixed(1)}%` : '—'}</strong></div>
          <div className="inspector-kv"><span>Profit Margin</span><strong>{f?.profitMargins != null ? `${(f.profitMargins * 100).toFixed(1)}%` : '—'}</strong></div>
          <div className="inspector-kv"><span>ROE</span><strong>{f?.returnOnEquity != null ? `${(f.returnOnEquity * 100).toFixed(1)}%` : '—'}</strong></div>
          <div className="inspector-kv"><span>Target Price</span><strong>{f?.targetMeanPrice != null ? `${currency}${f.targetMeanPrice}` : '—'}</strong></div>
        </div>
      );
    }

    if (agentKey === 'sentiment_analysis') {
      const s = result.sentiment_scores;
      return (
        <div className="inspector-kv-grid">
          <div className="inspector-kv"><span>Overall</span><strong>{String(s?.overall_sentiment ?? '—')}</strong></div>
          <div className="inspector-kv"><span>FinBERT Confidence</span><strong>{typeof s?.confidence === 'number' ? `${(s.confidence * 100).toFixed(1)}%` : '—'}</strong></div>
          <div className="inspector-kv"><span>Positive Articles</span><strong>{String(s?.positive_count ?? 0)}</strong></div>
          <div className="inspector-kv"><span>Negative Articles</span><strong>{String(s?.negative_count ?? 0)}</strong></div>
          <div className="inspector-kv"><span>Neutral Articles</span><strong>{String(s?.neutral_count ?? 0)}</strong></div>
          <div className="inspector-kv"><span>Cited Headlines</span><strong>{result.cited_news?.length ?? 0}</strong></div>
        </div>
      );
    }

    if (agentKey === 'risk_analysis') {
      const r = result.risk_metrics;
      return (
        <div className="inspector-kv-grid">
          {r ? Object.entries(r).map(([k, v]) => (
            <div className="inspector-kv" key={k}>
              <span>{k.replace(/_/g, ' ')}</span>
              <strong>{typeof v === 'number' ? v.toFixed(4) : String(v)}</strong>
            </div>
          )) : <div className="inspector-empty">No risk metrics available.</div>}
        </div>
      );
    }

    return (
      <div className="inspector-kv-grid">
        <div className="inspector-kv"><span>Quant Vote</span><strong>{result.final_decision.quant_analysis?.signal ?? 'N/A'}</strong></div>
        <div className="inspector-kv"><span>Fundamental Vote</span><strong>{result.final_decision.fundamental_analysis?.signal ?? 'N/A'}</strong></div>
        <div className="inspector-kv"><span>Sentiment Vote</span><strong>{result.final_decision.sentiment_analysis?.signal ?? 'N/A'}</strong></div>
        <div className="inspector-kv"><span>Risk Vote</span><strong>{result.final_decision.risk_analysis?.signal ?? 'N/A'}</strong></div>
        <div className="inspector-kv"><span>Final Consensus</span><strong>{result.final_decision.final_signal}</strong></div>
        <div className="inspector-kv"><span>Confidence</span><strong>{Math.round(result.final_decision.confidence_score * 100)}%</strong></div>
      </div>
    );
  };

  return (
    <div className="inspector-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="inspector-modal" onClick={(e) => e.stopPropagation()}>
        <div className="inspector-header" style={{ borderColor: `${bp.accent}33` }}>
          <div className="inspector-title-wrap">
            <div className="inspector-icon" style={{ background: `${bp.accent}18`, borderColor: `${bp.accent}44` }}>
              {bp.icon}
            </div>
            <div>
              <div className="inspector-node-tag" style={{ color: bp.accent }}>
                LangGraph Node · <code>{bp.nodeName}</code>
              </div>
              <h3>{bp.title}</h3>
            </div>
          </div>
          <button type="button" className="inspector-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <p className="inspector-role">{bp.role}</p>

        <div className="inspector-tabs">
          <button
            type="button"
            className={`inspector-tab ${activeTab === 'pipeline' ? 'active' : ''}`}
            onClick={() => setActiveTab('pipeline')}
          >
            How It Works
          </button>
          <button
            type="button"
            className={`inspector-tab ${activeTab === 'inputs' ? 'active' : ''}`}
            onClick={() => setActiveTab('inputs')}
          >
            Live Data Inputs
          </button>
          <button
            type="button"
            className={`inspector-tab ${activeTab === 'output' ? 'active' : ''}`}
            onClick={() => setActiveTab('output')}
          >
            Agent Output
          </button>
        </div>

        <div className="inspector-body">
          {activeTab === 'pipeline' && (
            <>
              <div className="inspector-sources">
                {bp.dataSources.map((src) => (
                  <span key={src} className="inspector-source-chip">{src}</span>
                ))}
              </div>
              <div className="inspector-steps">
                {bp.pipelineSteps.map((s) => (
                  <div key={s.step} className="inspector-step-card">
                    <div className="inspector-step-title" style={{ color: bp.accent }}>{s.step}</div>
                    <div className="inspector-step-detail">{s.detail}</div>
                  </div>
                ))}
              </div>
              <div className="inspector-formula">
                <span>Core Formula / Topology:</span>
                <code>{bp.formulaNote}</code>
              </div>
            </>
          )}

          {activeTab === 'inputs' && renderLiveInputs()}

          {activeTab === 'output' && (
            agentOutput ? (
              <div className="inspector-output-box">
                <div className="inspector-output-top">
                  <span>Verdict for <strong>{result?.resolved_symbol}</strong></span>
                  <span className={`signal-pill ${agentOutput.signal?.toLowerCase()}`}>
                    {agentOutput.signal?.toUpperCase()}
                  </span>
                </div>
                <p className="inspector-output-text">{agentOutput.reasoning}</p>
              </div>
            ) : (
              <div className="inspector-empty">
                No live agent output loaded yet. Analyze a stock on the Terminal page to view this agent's reasoning.
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
