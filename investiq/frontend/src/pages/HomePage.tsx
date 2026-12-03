import { useState } from 'react';
import { Link } from 'react-router-dom';
import AppShell from '../components/AppShell';
import AgentInspectorModal from '../components/AgentInspectorModal';
import type { AgentKey } from '../types/investiq';
import './HomePage.css';

const PILLARS: { key: AgentKey; icon: string; name: string; desc: string; accent: string }[] = [
  { key: 'quant_analysis', icon: '📊', name: 'Quant Agent', desc: 'Wilder RSI (14), MACD (12,26,9), SMA 20/50 crossovers and momentum regimes.', accent: '#00d4ff' },
  { key: 'fundamental_analysis', icon: '🔬', name: 'Fundamental Agent', desc: 'Trailing/Forward P/E, ROE, FCF, revenue growth, and analyst target consensus.', accent: '#a78bfa' },
  { key: 'sentiment_analysis', icon: '📰', name: 'Sentiment Agent', desc: 'ProsusAI/finbert scores live Yahoo Finance, Google News & DDGS headlines.', accent: '#f472b6' },
  { key: 'risk_analysis', icon: '⚠️', name: 'Risk Agent', desc: 'Annualized volatility, Historical & Parametric 95% VaR, and Max Drawdown.', accent: '#fbbf24' },
  { key: 'meta_analysis', icon: '🧠', name: 'Meta Consensus', desc: 'Resolves conflicting specialist votes into one confidence-weighted verdict.', accent: '#10b981' },
];

export default function HomePage() {
  const [inspected, setInspected] = useState<AgentKey | null>(null);

  return (
    <AppShell>
      <div className="t-container home-dark">
        {/* Hero */}
        <section className="home-hero">
          <div className="home-eyebrow">
            <span className="status-dot" />
            LangGraph Multi-Agent Consensus · NSE / BSE / NASDAQ
          </div>
          <h1 className="home-title">
            One verdict, reached by <span>five agents</span> that don&apos;t agree by default
          </h1>
          <p className="home-lead">
            InvestIQ runs Quant, Fundamental, FinBERT Sentiment, Risk, and Meta agents concurrently on any global or Indian equity—each argues its case independently before a weighted consensus resolves what holds up.
          </p>
          <div className="home-ctas">
            <Link to="/analyze" className="terminal-cta-btn home-primary-cta">
              ⚡ Launch Research Terminal
            </Link>
            <Link to="/compare" className="term-ghost-btn home-sec-cta">
              ⚖️ Compare Two Stocks
            </Link>
            <Link to="/agents" className="term-ghost-btn home-sec-cta">
              🧠 Explore LangGraph DAG
            </Link>
          </div>

          {/* Live Console Preview */}
          <div className="t-card home-console">
            <div className="home-console-top">
              <div className="home-console-ticker">
                <strong>RELIANCE.NS</strong>
                <span>NSE · Live Multi-Agent Deliberation</span>
              </div>
              <div className="home-console-badges">
                <span>📊 Live yfinance</span>
                <span>🧠 FinBERT</span>
                <span>✅ Cited Sources</span>
              </div>
            </div>
            <div className="home-console-body">
              <div className="home-console-agents">
                <button type="button" className="home-agent-row" onClick={() => setInspected('quant_analysis')}>
                  <span className="home-agent-ic">📊</span>
                  <div className="home-agent-meta"><strong>Quant</strong><span>MACD bullish cross · SMA 20 &gt; SMA 50</span></div>
                  <span className="signal-pill buy">BUY</span>
                </button>
                <button type="button" className="home-agent-row" onClick={() => setInspected('fundamental_analysis')}>
                  <span className="home-agent-ic">🔬</span>
                  <div className="home-agent-meta"><strong>Fundamental</strong><span>P/E in line with sector · Strong FCF</span></div>
                  <span className="signal-pill hold">HOLD</span>
                </button>
                <button type="button" className="home-agent-row" onClick={() => setInspected('sentiment_analysis')}>
                  <span className="home-agent-ic">📰</span>
                  <div className="home-agent-meta"><strong>Sentiment</strong><span>FinBERT positive headline skew (84%)</span></div>
                  <span className="signal-pill buy">BUY</span>
                </button>
                <button type="button" className="home-agent-row" onClick={() => setInspected('risk_analysis')}>
                  <span className="home-agent-ic">⚠️</span>
                  <div className="home-agent-meta"><strong>Risk</strong><span>Moderate volatility · Controlled MaxDD</span></div>
                  <span className="signal-pill buy">BUY</span>
                </button>
              </div>
              <div className="home-console-verdict" onClick={() => setInspected('meta_analysis')} style={{ cursor: 'pointer' }}>
                <div className="home-ring"><span>84%</span></div>
                <div className="home-verdict-label">CONSENSUS: BUY</div>
                <p>Click any agent row to inspect how its pipeline works.</p>
              </div>
            </div>
          </div>
        </section>

        {/* Five Specialists (Clickable) */}
        <section className="home-section">
          <div className="home-section-head">
            <div className="t-label">Interactive Agent Architecture</div>
            <h2>Five specialists, one resolved argument</h2>
            <p>Click any specialist card below to inspect its LangGraph node, data sources, and mathematical formulas.</p>
          </div>
          <div className="home-pillars-grid">
            {PILLARS.map((p) => (
              <button
                key={p.key}
                type="button"
                className="t-card home-pillar-card"
                onClick={() => setInspected(p.key)}
              >
                <div className="home-pillar-ic" style={{ background: `${p.accent}18`, borderColor: `${p.accent}44` }}>
                  {p.icon}
                </div>
                <h3>{p.name}</h3>
                <p>{p.desc}</p>
                <span className="home-pillar-link" style={{ color: p.accent }}>Inspect node →</span>
              </button>
            ))}
          </div>
        </section>

        {/* Capabilities Strip */}
        <section className="home-features-grid">
          <div className="t-card home-feat-card">
            <div className="t-label">Research Charting</div>
            <h3>1M–1Y Interactive Technicals</h3>
            <p>Toggle SMA 20, SMA 50, Volume bars, and normalized benchmark overlays against S&amp;P 500 or NIFTY 50.</p>
            <Link to="/analyze" className="term-ghost-btn">Open Terminal →</Link>
          </div>
          <div className="t-card home-feat-card">
            <div className="t-label">Side-by-Side</div>
            <h3>Head-to-Head Equity Compare</h3>
            <p>Run parallel multi-agent pipelines on two tickers simultaneously and compare normalized returns &amp; KPIs.</p>
            <Link to="/compare" className="term-ghost-btn">Compare Stocks →</Link>
          </div>
          <div className="t-card home-feat-card">
            <div className="t-label">Portfolio Memory</div>
            <h3>Watchlist &amp; Session History</h3>
            <p>Bookmark high-conviction tickers and revisit past consensus verdicts with confidence scores.</p>
            <Link to="/watchlist" className="term-ghost-btn">View Watchlist →</Link>
          </div>
        </section>
      </div>

      <AgentInspectorModal
        agentKey={inspected}
        result={null}
        onClose={() => setInspected(null)}
      />
    </AppShell>
  );
}
