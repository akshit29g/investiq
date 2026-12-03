export interface AgentAnalysis {
  signal: string;
  reasoning: string;
}

export interface PricePoint {
  date: string;
  close: number;
  volume?: number;
  sma20?: number | null;
  sma50?: number | null;
  benchmark_close?: number | null;
}

export interface CitedArticle {
  headline: string;
  source: string;
  url: string;
  publication_time?: string;
  sentiment_label: string;
  sentiment_score: number | null;
}

export interface FundamentalsData {
  currentPrice?: number | null;
  targetMeanPrice?: number | null;
  recommendationKey?: string | null;
  numberOfAnalystOpinions?: number | null;
  marketCap?: number | null;
  trailingPE?: number | null;
  forwardPE?: number | null;
  priceToBook?: number | null;
  debtToEquity?: number | null;
  freeCashflow?: number | null;
  revenueGrowth?: number | null;
  earningsGrowth?: number | null;
  profitMargins?: number | null;
  operatingMargins?: number | null;
  returnOnEquity?: number | null;
  dividendYield?: number | null;
}

export interface TechnicalIndicatorsData {
  RSI_14?: number | null;
  MACD?: number | null;
  MACD_Signal?: number | null;
  SMA_20?: number | null;
  SMA_50?: number | null;
  EMA_20?: number | null;
  signal?: string;
  reasons?: string[];
}

export interface AnalysisResult {
  symbol: string;
  resolved_symbol: string;
  final_decision: {
    final_signal: string;
    confidence_score: number;
    reasoning: string;
    quant_analysis?: AgentAnalysis;
    fundamental_analysis?: AgentAnalysis;
    sentiment_analysis?: AgentAnalysis;
    risk_analysis?: AgentAnalysis;
  };
  price_history?: PricePoint[];
  risk_metrics?: Record<string, number | string>;
  sentiment_scores?: Record<string, number | string>;
  cited_news?: CitedArticle[];
  fundamentals?: FundamentalsData;
  technical_indicators?: TechnicalIndicatorsData;
  benchmark_symbol?: string;
  benchmark_name?: string;
  is_demo_mode?: boolean;
  cached?: boolean;
}

export interface TrendingStock {
  symbol: string;
  name: string;
  price: number;
  currency: string;
  change_pct: number;
  up: boolean;
  data: number[];
}

export interface SymbolSuggestion {
  symbol: string;
  name: string;
  exchange: string;
  type: string;
  logo_url?: string;
}

export interface HistoryEntry {
  symbol: string;
  resolved_symbol: string;
  signal: string;
  confidence: number;
  price?: number | null;
  currency: string;
  timestamp: string;
}

export type AgentKey =
  | 'quant_analysis'
  | 'fundamental_analysis'
  | 'sentiment_analysis'
  | 'risk_analysis'
  | 'meta_analysis';

export const API_BASE = import.meta.env.VITE_API_URL
  ? `${import.meta.env.VITE_API_URL}/api`
  : 'http://localhost:8000/api';
