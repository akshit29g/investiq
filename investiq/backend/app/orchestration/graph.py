from concurrent.futures import ThreadPoolExecutor
import datetime
import threading
from typing import Optional
import pandas as pd
from langgraph.graph import StateGraph, START, END
from app.agents.state import AgentState
from app.agents.quantitative import quant_agent
from app.agents.fundamental import fundamental_agent
from app.agents.sentiment import sentiment_agent
from app.agents.risk import risk_agent
from app.agents.meta import meta_agent
from app.data.market_data import MarketDataAdapter
from app.data.news_data import NewsDataAdapter
from app.risk.engine import RiskEngine
from app.quantitative.indicators import QuantitativeEngine
from app.sentiment.engine import SentimentEngine

# Lazy-loaded singleton sentiment engine (thread-safe; warmed on app startup)
_sentiment_engine = None
_sentiment_lock = threading.Lock()


def get_sentiment_engine():
    global _sentiment_engine
    if _sentiment_engine is None:
        with _sentiment_lock:
            if _sentiment_engine is None:
                _sentiment_engine = SentimentEngine()
    return _sentiment_engine


def _safe_float(val, digits: int = 2):
    if val is None or pd.isna(val):
        return None
    return round(float(val), digits)


def _extract_price_history(quant_df: pd.DataFrame, benchmark_df: Optional[pd.DataFrame] = None) -> list:
    """Extract up to 1Y daily price history with SMA20, SMA50, volume, and benchmark close."""
    if quant_df is None or quant_df.empty or "Close" not in quant_df:
        return []

    bench_map = {}
    if benchmark_df is not None and not benchmark_df.empty and "Close" in benchmark_df:
        for b_idx, b_row in benchmark_df.iterrows():
            b_close = b_row.get("Close")
            if pd.notna(b_close):
                b_date = b_idx.strftime("%Y-%m-%d") if hasattr(b_idx, "strftime") else str(b_idx)[:10]
                bench_map[b_date] = round(float(b_close), 2)

    history = []
    last_bench = None
    for idx, row in quant_df.iterrows():
        close_val = row.get("Close")
        if pd.isna(close_val):
            continue
        date_str = idx.strftime("%Y-%m-%d") if hasattr(idx, "strftime") else str(idx)[:10]
        if date_str in bench_map:
            last_bench = bench_map[date_str]

        vol_val = row.get("Volume")
        history.append({
            "date": date_str,
            "close": round(float(close_val), 2),
            "volume": int(vol_val) if vol_val is not None and pd.notna(vol_val) else 0,
            "sma20": _safe_float(row.get("SMA_20"), 2),
            "sma50": _safe_float(row.get("SMA_50"), 2),
            "benchmark_close": last_bench,
        })
    return history


def _extract_technical_indicators(quant_df: pd.DataFrame, quant_signals: dict) -> dict:
    """Extract latest scalar technical indicator values alongside quant signals."""
    if quant_df is None or quant_df.empty:
        return dict(quant_signals or {})
    latest = quant_df.iloc[-1]
    return {
        "RSI_14": _safe_float(latest.get("RSI_14"), 2),
        "MACD": _safe_float(latest.get("MACD"), 3),
        "MACD_Signal": _safe_float(latest.get("MACD_Signal"), 3),
        "SMA_20": _safe_float(latest.get("SMA_20"), 2),
        "SMA_50": _safe_float(latest.get("SMA_50"), 2),
        "EMA_20": _safe_float(latest.get("EMA_20"), 2),
        "signal": (quant_signals or {}).get("signal", "NEUTRAL"),
        "reasons": (quant_signals or {}).get("reasons", []),
    }


def _extract_cited_news(news: list, news_sentiment: list, limit: int = 8) -> list:
    """Return top scored news articles with URLs and per-article FinBERT labels/scores."""
    cited = []
    if news_sentiment:
        for item in news_sentiment[:limit]:
            art = item.get("article") or {}
            cited.append({
                "headline": art.get("headline", ""),
                "source": art.get("source", ""),
                "url": art.get("url", ""),
                "publication_time": art.get("publication_time", ""),
                "sentiment_label": str(item.get("sentiment_label", "NEUTRAL")).upper(),
                "sentiment_score": round(float(item.get("sentiment_score", 0.0)), 4),
            })
        return cited

    for art in (news or [])[:limit]:
        cited.append({
            "headline": art.get("headline", ""),
            "source": art.get("source", ""),
            "url": art.get("url", ""),
            "publication_time": art.get("publication_time", ""),
            "sentiment_label": "NEUTRAL",
            "sentiment_score": None,
        })
    return cited


def ingest_data_node(state: AgentState) -> dict:
    symbol = state.get("symbol")
    is_indian = bool(symbol and symbol.upper().endswith((".NS", ".BO")))
    benchmark_symbol = "^NSEI" if is_indian else "^GSPC"
    benchmark_name = "NIFTY 50" if is_indian else "S&P 500"

    # 1. Fetch market history, benchmark history, fundamentals, and news concurrently
    with ThreadPoolExecutor(max_workers=4) as pool:
        hist_future = pool.submit(MarketDataAdapter.get_historical_data, symbol)
        bench_future = pool.submit(MarketDataAdapter.get_historical_data, benchmark_symbol)
        fund_future = pool.submit(MarketDataAdapter.get_fundamentals, symbol)
        news_future = pool.submit(NewsDataAdapter.get_company_news, symbol)

        historical_df = hist_future.result()
        if historical_df is None or historical_df.empty:
            raise ValueError(f"No market data found for symbol: {symbol}")

        benchmark_df = bench_future.result()
        fundamentals = fund_future.result() or {}
        if fundamentals.get("currentPrice") is None and "Close" in historical_df:
            last_close = historical_df["Close"].dropna()
            if not last_close.empty:
                fundamentals["currentPrice"] = round(float(last_close.iloc[-1]), 2)
        news = news_future.result()

    # 2. Run quantitative, risk, and sentiment engines
    risk_metrics = RiskEngine.calculate_metrics(historical_df)

    quant_df = QuantitativeEngine.calculate_indicators(historical_df)
    quant_signals = QuantitativeEngine.generate_signals(quant_df)
    technical_indicators = _extract_technical_indicators(quant_df, quant_signals)

    engine = get_sentiment_engine()
    news_sentiment = engine.analyze_news(news)
    aggregate_sentiment = engine.get_aggregate_sentiment(news_sentiment)
    cited_news = _extract_cited_news(news, news_sentiment)

    price_history = _extract_price_history(quant_df, benchmark_df)

    return {
        "market_data": None,  # Removed historical_df.to_dict() to prevent state bloat
        "price_history": price_history,
        "news_data": news,
        "fundamentals": fundamentals,
        "risk_metrics": risk_metrics,
        "quant_indicators": quant_signals,
        "technical_indicators": technical_indicators,
        "sentiment_scores": aggregate_sentiment,
        "cited_news": cited_news,
        "benchmark_symbol": benchmark_symbol,
        "benchmark_name": benchmark_name,
    }


def build_graph():
    builder = StateGraph(AgentState)

    # Add nodes
    builder.add_node("ingest", ingest_data_node)
    builder.add_node("quant", quant_agent)
    builder.add_node("fundamental", fundamental_agent)
    builder.add_node("sentiment", sentiment_agent)
    builder.add_node("risk", risk_agent)
    builder.add_node("meta", meta_agent)

    # Fan-out specialist agents in parallel from ingest, then join at meta
    builder.add_edge(START, "ingest")
    builder.add_edge("ingest", "quant")
    builder.add_edge("ingest", "fundamental")
    builder.add_edge("ingest", "sentiment")
    builder.add_edge("ingest", "risk")
    builder.add_edge(["quant", "fundamental", "sentiment", "risk"], "meta")
    builder.add_edge("meta", END)

    # Compile graph
    return builder.compile()


# Global graph instance
workflow = build_graph()
