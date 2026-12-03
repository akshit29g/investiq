import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import HomePage from './pages/HomePage';
import AnalyzePage from './pages/AnalyzePage';
import ComparePage from './pages/ComparePage';
import PortfolioPage from './pages/PortfolioPage';
import WatchlistPage from './pages/WatchlistPage';
import AgentsPage from './pages/AgentsPage';
import AboutPage from './pages/AboutPage';
import LoginPage from './pages/LoginPage';
import AppShell from './components/AppShell';
import './index.css';
import './App.css';

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/analyze" element={<AnalyzePage />} />
          <Route path="/compare" element={<ComparePage />} />
          <Route path="/portfolio" element={<PortfolioPage />} />
          <Route path="/watchlist" element={<WatchlistPage />} />
          <Route path="/agents" element={<AgentsPage />} />
          <Route path="/about" element={<AppShell><AboutPage /></AppShell>} />
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  );
}
