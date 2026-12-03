import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AppShell from '../components/AppShell';
import { API_BASE } from '../types/investiq';
import './LoginPage.css';

export default function LoginPage() {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const endpoint = isLogin ? '/auth/login' : '/auth/register';
      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || 'Authentication failed.');
      }
      localStorage.setItem('investiq_user_email', data.email);
      localStorage.setItem('investiq_auth_token', data.token);
      navigate('/analyze');
    } catch (err: any) {
      setError(err.message || 'Authentication error.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppShell>
      <div className="auth-shell">
        <div className="t-card auth-card">
          <div className="auth-card-top">
            <div>
              <div className="t-label">SQLite Session Auth</div>
              <h1>{isLogin ? 'Sign in to InvestIQ' : 'Create an account'}</h1>
            </div>
            <button
              type="button"
              className="term-ghost-btn"
              onClick={() => {
                setIsLogin(!isLogin);
                setError('');
              }}
            >
              {isLogin ? 'Sign up' : 'Log in'}
            </button>
          </div>

          {error && <div className="term-error-box">⚠️ {error}</div>}

          <form onSubmit={handleSubmit} className="auth-form">
            <input
              type="email"
              className="term-search-input"
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <input
              type="password"
              className="term-search-input"
              placeholder="Password (min 6 characters)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={6}
              required
            />
            <button type="submit" className="term-analyze-btn" disabled={loading}>
              {loading ? 'Please wait…' : isLogin ? 'Sign in' : 'Create Account'}
            </button>
          </form>

          <div className="auth-divider">or</div>

          <Link to="/analyze" className="term-ghost-btn auth-guest-btn">
            Continue in Guest Mode →
          </Link>

          <p className="auth-disclaimer">
            For informational and educational purposes only; not financial advice.
          </p>
        </div>
      </div>
    </AppShell>
  );
}
