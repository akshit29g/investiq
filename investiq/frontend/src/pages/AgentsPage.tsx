import { useState } from 'react';
import { Link } from 'react-router-dom';
import AppShell from '../components/AppShell';
import AgentInspectorModal, { AGENT_BLUEPRINTS } from '../components/AgentInspectorModal';
import type { AgentKey } from '../types/investiq';
import './AgentsPage.css';

const SPECIALIST_KEYS: AgentKey[] = [
  'quant_analysis',
  'fundamental_analysis',
  'sentiment_analysis',
  'risk_analysis',
];

export default function AgentsPage() {
  const [selected, setSelected] = useState<AgentKey | null>(null);

  return (
    <AppShell>
      <div className="t-container">
        <div className="t-card arch-hero">
          <div>
            <div className="t-label">LangGraph State-Machine Architecture</div>
            <h1 className="arch-title">Multi-Agent Deliberation Pipeline</h1>
            <p className="arch-sub">
              InvestIQ executes a fan-out / fan-in LangGraph DAG. Each specialist agent reasons independently over isolated domain metrics before the Meta-Agent resolves conflicts into a confidence-weighted verdict. Click any agent node below to inspect its exact pipeline, inputs, and formulas.
            </p>
          </div>
          <Link to="/analyze" className="terminal-cta-btn">Launch Live Terminal →</Link>
        </div>

        {/* Interactive DAG Visualization */}
        <div className="t-card arch-dag-card">
          <div className="t-label" style={{ marginBottom: 18 }}>Interactive Execution Graph (Click any node)</div>

          <div className="dag-stage">
            <div className="dag-node dag-ingest">
              <span className="dag-badge">STAGE 1 · CONCURRENT INGESTION</span>
              <strong>Data Ingestion Engine</strong>
              <p>ThreadPoolExecutor fetches 1Y OHLCV, Benchmark (^GSPC / ^NSEI), Fundamentals, &amp; RSS/DDGS News, then runs Quant, Risk &amp; FinBERT engines.</p>
            </div>
          </div>

          <div className="dag-connector">
            <span>Fan-Out (Parallel Execution)</span>
          </div>

          <div className="dag-specialists-row">
            {SPECIALIST_KEYS.map((key) => {
              const bp = AGENT_BLUEPRINTS[key];
              return (
                <button
                  key={key}
                  type="button"
                  className="dag-node dag-specialist"
                  style={{ borderColor: `${bp.accent}44` }}
                  onClick={() => setSelected(key)}
                >
                  <div className="dag-node-top">
                    <span className="dag-icon">{bp.icon}</span>
                    <span className="dag-node-chip" style={{ color: bp.accent }}>{bp.nodeName}</span>
                  </div>
                  <strong>{bp.title}</strong>
                  <p>{bp.role}</p>
                  <span className="dag-inspect-cta" style={{ color: bp.accent }}>
                    Click to inspect pipeline →
                  </span>
                </button>
              );
            })}
          </div>

          <div className="dag-connector">
            <span>Fan-In Join Barrier</span>
          </div>

          <div className="dag-stage">
            <button
              type="button"
              className="dag-node dag-meta"
              onClick={() => setSelected('meta_analysis')}
            >
              <div className="dag-node-top">
                <span className="dag-icon">🧠</span>
                <span className="dag-node-chip" style={{ color: '#10b981' }}>Meta-Consensus Node</span>
              </div>
              <strong>Meta-Consensus Moderator → END</strong>
              <p>Weighs all four independent specialist signals, flags divergences, and emits final BUY / HOLD / SELL consensus with calibrated confidence.</p>
              <span className="dag-inspect-cta" style={{ color: '#10b981' }}>
                Click to inspect Meta logic →
              </span>
            </button>
          </div>
        </div>
      </div>

      <AgentInspectorModal
        agentKey={selected}
        result={null}
        onClose={() => setSelected(null)}
      />
    </AppShell>
  );
}
