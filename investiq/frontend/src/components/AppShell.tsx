import { type ReactNode, useState } from 'react';
import { NavLink, Link } from 'react-router-dom';
import { useTheme } from '../context/ThemeContext';
import './AppShell.css';

interface Props {
  children: ReactNode;
}

export default function AppShell({ children }: Props) {
  const { theme, toggleTheme } = useTheme();
  const [userEmail, setUserEmail] = useState<string | null>(() => {
    try {
      return localStorage.getItem('investiq_user_email');
    } catch {
      return null;
    }
  });

  const handleLogout = () => {
    localStorage.removeItem('investiq_user_email');
    localStorage.removeItem('investiq_auth_token');
    setUserEmail(null);
  };

  return (
    <div className="terminal-shell">
      <header className="terminal-nav">
        <div className="terminal-nav-inner">
          <Link to="/" className="terminal-brand">
            <span className="terminal-brand-mark">IQ</span>
            <span className="terminal-brand-text">
              InvestIQ
              <span className="terminal-brand-sub">Multi-Agent Research</span>
            </span>
          </Link>

          <nav className="terminal-links">
            <NavLink to="/" end className={({ isActive }) => `terminal-link ${isActive ? 'active' : ''}`}>
              Overview
            </NavLink>
            <NavLink to="/analyze" className={({ isActive }) => `terminal-link ${isActive ? 'active' : ''}`}>
              Terminal
            </NavLink>
            <NavLink to="/compare" className={({ isActive }) => `terminal-link ${isActive ? 'active' : ''}`}>
              Compare
            </NavLink>
            <NavLink to="/portfolio" className={({ isActive }) => `terminal-link ${isActive ? 'active' : ''}`}>
              Portfolio
            </NavLink>
            <NavLink to="/watchlist" className={({ isActive }) => `terminal-link ${isActive ? 'active' : ''}`}>
              Watchlist
            </NavLink>
            <NavLink to="/agents" className={({ isActive }) => `terminal-link ${isActive ? 'active' : ''}`}>
              Agents
            </NavLink>
            <NavLink to="/about" className={({ isActive }) => `terminal-link ${isActive ? 'active' : ''}`}>
              About
            </NavLink>
          </nav>

          <div className="terminal-nav-right">
            <button
              type="button"
              className="theme-toggle-btn"
              onClick={toggleTheme}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? '☀️ Light' : '🌙 Dark'}
            </button>
            {userEmail ? (
              <button type="button" className="terminal-user-btn" onClick={handleLogout} title="Sign out">
                {userEmail.split('@')[0]} · Sign out
              </button>
            ) : (
              <Link to="/login" className="terminal-user-btn">
                Sign in
              </Link>
            )}
            <Link to="/analyze" className="terminal-cta-btn">
              Launch Terminal
            </Link>
          </div>
        </div>
      </header>

      <main className="terminal-main">{children}</main>

      <footer className="terminal-footer">
        <div className="terminal-footer-inner">
          <div>
            <span>© 2026 <strong>InvestIQ</strong> · Autonomous Multi-Agent Consensus Engine</span>
            <span className="terminal-disclaimer">
              For informational and educational purposes only; not financial advice.
            </span>
          </div>
          <div className="terminal-footer-links">
            <Link to="/agents">LangGraph Pipeline</Link>
            <Link to="/compare">Compare Equities</Link>
            <Link to="/watchlist">Watchlist</Link>
            <Link to="/about">Methodology</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
