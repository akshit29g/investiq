import type { HistoryEntry } from '../types/investiq';

const WATCHLIST_KEY = 'investiq_watchlist_v1';
const HISTORY_KEY = 'investiq_history_v1';

export function getWatchlist(): string[] {
  try {
    const raw = localStorage.getItem(WATCHLIST_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function toggleWatchlistSymbol(symbol: string): string[] {
  const upper = symbol.toUpperCase();
  const current = getWatchlist();
  const next = current.includes(upper)
    ? current.filter((s) => s !== upper)
    : [upper, ...current];
  localStorage.setItem(WATCHLIST_KEY, JSON.stringify(next));
  return next;
}

export function getAnalysisHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAnalysisToHistory(entry: HistoryEntry): HistoryEntry[] {
  const current = getAnalysisHistory().filter(
    (h) => h.resolved_symbol !== entry.resolved_symbol
  );
  const next = [entry, ...current].slice(0, 20);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  return next;
}

export function clearAnalysisHistory(): void {
  localStorage.removeItem(HISTORY_KEY);
}

export function formatMarketCap(val: number | null | undefined, currency: string): string {
  if (val == null || Number.isNaN(val)) return '—';
  if (val >= 1e12) return `${currency}${(val / 1e12).toFixed(2)}T`;
  if (val >= 1e9) return `${currency}${(val / 1e9).toFixed(2)}B`;
  if (val >= 1e6) return `${currency}${(val / 1e6).toFixed(2)}M`;
  return `${currency}${val.toLocaleString()}`;
}

export function formatChartDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
