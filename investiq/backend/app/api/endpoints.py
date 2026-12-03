import json
import threading
import time
import yfinance as yf
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from typing import Dict, Any, Optional, List
from app.orchestration.graph import workflow
from app.agents.llm_factory import get_llm
from app.data.market_data import MarketDataAdapter
from app.data.peers import get_sector_peers
from app.data.symbol_resolver import resolve_symbol, search_symbols
from app.quantitative.backtest import run_backtest
from app.quantitative.portfolio import analyze_portfolio
from app.db import (
    authenticate_user,
    create_alert,
    delete_alert,
    get_analysis_history,
    get_cached_analysis,
    init_db,
    list_alerts,
    register_user,
    save_analysis,
)
from starlette.concurrency import run_in_threadpool

init_db()
router = APIRouter()

_TRENDING_SYMBOLS = [
    ("AAPL", "Apple Inc."),
    ("NVDA", "NVIDIA Corp."),
    ("RELIANCE.NS", "Reliance Ind."),
    ("TSLA", "Tesla Inc."),
]
_TRENDING_TTL_SECONDS = 600  # 10 minutes
_trending_cache: Dict[str, Any] = {"expires_at": 0.0, "data": []}
_trending_lock = threading.Lock()


class TrendingStock(BaseModel):
    symbol: str
    name: str
    price: float
    currency: str
    change_pct: float
    up: bool
    data: List[float]


def _build_trending_item(symbol: str, name: str, close_series) -> Optional[Dict[str, Any]]:
    closes = [round(float(x), 2) for x in close_series.dropna().tolist()]
    if len(closes) < 2:
        return None
    latest = closes[-1]
    prev = closes[-2]
    change_pct = round(((latest - prev) / prev) * 100, 2) if prev else 0.0
    currency = "₹" if symbol.endswith((".NS", ".BO")) else "$"
    return {
        "symbol": symbol,
        "name": name,
        "price": latest,
        "currency": currency,
        "change_pct": change_pct,
        "up": change_pct >= 0,
        "data": closes[-14:],
    }


def _get_trending_stocks() -> List[Dict[str, Any]]:
    now = time.monotonic()
    with _trending_lock:
        if _trending_cache["data"] and now < _trending_cache["expires_at"]:
            return _trending_cache["data"]

    symbols = [sym for sym, _ in _TRENDING_SYMBOLS]
    items: List[Dict[str, Any]] = []
    try:
        df = yf.download(symbols, period="1mo", interval="1d", group_by="ticker", progress=False, threads=False)
        for sym, name in _TRENDING_SYMBOLS:
            try:
                sub = df[sym] if sym in df else None
                if sub is not None and "Close" in sub:
                    item = _build_trending_item(sym, name, sub["Close"])
                    if item:
                        items.append(item)
            except Exception as e:
                print(f"Trending parse error for {sym}: {e}")
    except Exception as e:
        print(f"Trending batch download failed: {e}")

    if not items:
        for sym, name in _TRENDING_SYMBOLS:
            df_single = MarketDataAdapter.get_historical_data(sym, period="1mo", interval="1d")
            if df_single is not None and not df_single.empty and "Close" in df_single:
                item = _build_trending_item(sym, name, df_single["Close"])
                if item:
                    items.append(item)

    if items:
        with _trending_lock:
            _trending_cache["data"] = items
            _trending_cache["expires_at"] = time.monotonic() + _TRENDING_TTL_SECONDS
    return items


@router.get("/trending", response_model=List[TrendingStock])
async def get_trending():
    """
    Return cached live market snapshot (price, % change, sparkline) for trending tickers.
    """
    return await run_in_threadpool(_get_trending_stocks)

class AnalyzeRequest(BaseModel):
    symbol: str
    provider: Optional[str] = None
    api_key: Optional[str] = None
    risk_profile: Optional[str] = "balanced"
    agent_weights: Optional[Dict[str, float]] = None

class AnalyzeResponse(BaseModel):
    symbol: str
    resolved_symbol: str
    final_decision: Dict[str, Any]
    price_history: List[Dict[str, Any]] = []
    risk_metrics: Optional[Dict[str, Any]]
    sentiment_scores: Optional[Dict[str, Any]]
    cited_news: List[Dict[str, Any]] = []
    fundamentals: Optional[Dict[str, Any]] = None
    technical_indicators: Optional[Dict[str, Any]] = None
    benchmark_symbol: Optional[str] = None
    benchmark_name: Optional[str] = None
    is_demo_mode: bool = False
    cached: bool = False


class AuthRequest(BaseModel):
    email: str
    password: str


class PortfolioHolding(BaseModel):
    symbol: str
    weight: float


class PortfolioRequest(BaseModel):
    holdings: List[PortfolioHolding]


class ChatRequest(BaseModel):
    symbol: str
    question: str
    context: Dict[str, Any]
    provider: Optional[str] = None
    api_key: Optional[str] = None


class AlertRequest(BaseModel):
    symbol: str
    alert_type: str  # price_above | price_below | signal_flip
    target_price: Optional[float] = None
    baseline_signal: Optional[str] = None

class SymbolSuggestion(BaseModel):
    symbol: str
    name: str
    exchange: str
    type: str
    logo_url: str = ""

@router.get("/search", response_model=List[SymbolSuggestion])
async def search_stock_symbols(q: str = Query(..., min_length=1, description="Company name or partial ticker")):
    """
    Search for stock symbols by company name or ticker (used for autocomplete).
    """
    try:
        results = await run_in_threadpool(search_symbols, q)
        return results
    except Exception as e:
        print(f"Symbol search error: {e}")
        return []

def _build_analyze_response(raw_input: str, resolved: str, result: Dict[str, Any], cached: bool = False) -> Dict[str, Any]:
    final_decision = dict(result.get("final_decision") or {})
    final_decision["quant_analysis"] = result.get("quant_analysis")
    final_decision["fundamental_analysis"] = result.get("fundamental_analysis")
    final_decision["sentiment_analysis"] = result.get("sentiment_analysis")
    final_decision["risk_analysis"] = result.get("risk_analysis")

    news_data = result.get("news_data", [])
    is_demo = bool(news_data and isinstance(news_data, list) and news_data[0].get("source") == "Demo Dataset")

    return {
        "symbol": raw_input,
        "resolved_symbol": resolved,
        "final_decision": final_decision,
        "price_history": result.get("price_history", []),
        "risk_metrics": result.get("risk_metrics"),
        "sentiment_scores": result.get("sentiment_scores"),
        "cited_news": result.get("cited_news", []),
        "fundamentals": result.get("fundamentals"),
        "technical_indicators": result.get("technical_indicators"),
        "benchmark_symbol": result.get("benchmark_symbol"),
        "benchmark_name": result.get("benchmark_name"),
        "is_demo_mode": is_demo,
        "cached": cached,
    }


def _classify_error(e: Exception) -> tuple[int, str]:
    msg = str(e)
    print(f"Server Error: {msg}")
    if "429" in msg or "RESOURCE_EXHAUSTED" in msg or "rate limit" in msg.lower():
        return 429, "LLM API rate/quota limit reached. Please wait or provide another API key."
    if "401" in msg or "403" in msg or "invalid api key" in msg.lower() or "api_key" in msg.lower():
        return 401, "Invalid or unauthorized LLM API key."
    return 500, "Internal Server Error during analysis."


@router.post("/analyze", response_model=AnalyzeResponse)
async def analyze_stock(request: AnalyzeRequest):
    """
    Run the full LangGraph orchestration pipeline for a given stock symbol.
    Uses a 15-minute SQLite cache when no custom API key is supplied.
    """
    try:
        raw_input = request.symbol.strip()

        resolved = await run_in_threadpool(resolve_symbol, raw_input)
        if not resolved:
            raise ValueError(
                f"Could not find a stock symbol for '{raw_input}'. "
                f"Try a specific ticker like 'RELIANCE.NS', 'AAPL', or 'TCS.NS'."
            )

        is_default_profile = (request.risk_profile or "balanced").lower() == "balanced" and not request.agent_weights
        if not request.api_key and is_default_profile:
            cached_payload = await run_in_threadpool(get_cached_analysis, resolved, 900)
            if cached_payload:
                cached_payload["symbol"] = raw_input
                return AnalyzeResponse(**cached_payload)

        initial_state = {
            "symbol": resolved,
            "provider": request.provider,
            "api_key": request.api_key,
            "risk_profile": request.risk_profile or "balanced",
            "agent_weights": request.agent_weights,
        }
        result = await run_in_threadpool(workflow.invoke, initial_state)
        payload = _build_analyze_response(raw_input, resolved, result, cached=False)
        await run_in_threadpool(save_analysis, resolved, payload)
        return AnalyzeResponse(**payload)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        code, detail = _classify_error(e)
        raise HTTPException(status_code=code, detail=detail)


@router.post("/analyze/stream")
async def analyze_stock_stream(request: AnalyzeRequest):
    """
    Stream live LangGraph node progress over Server-Sent Events (SSE).
    """
    raw_input = request.symbol.strip()
    resolved = await run_in_threadpool(resolve_symbol, raw_input)
    if not resolved:
        raise HTTPException(
            status_code=400,
            detail=f"Could not find a stock symbol for '{raw_input}'. Try 'RELIANCE.NS', 'AAPL', or 'TCS.NS'."
        )

    def event_generator():
        try:
            is_default_profile = (request.risk_profile or "balanced").lower() == "balanced" and not request.agent_weights
            if not request.api_key and is_default_profile:
                cached_payload = get_cached_analysis(resolved, 900)
                if cached_payload:
                    cached_payload["symbol"] = raw_input
                    for node in ("ingest", "quant", "fundamental", "sentiment", "risk", "meta"):
                        yield f"data: {json.dumps({'type': 'stage', 'node': node, 'cached': True})}\n\n"
                    yield f"data: {json.dumps({'type': 'complete', 'data': cached_payload})}\n\n"
                    return

            initial_state = {
                "symbol": resolved,
                "provider": request.provider,
                "api_key": request.api_key,
                "risk_profile": request.risk_profile or "balanced",
                "agent_weights": request.agent_weights,
            }
            merged_state: Dict[str, Any] = dict(initial_state)

            for chunk in workflow.stream(initial_state, stream_mode="updates"):
                for node_name, update in chunk.items():
                    if isinstance(update, dict):
                        merged_state.update(update)
                    partial: Dict[str, Any] = {}
                    if node_name in ("quant", "fundamental", "sentiment", "risk"):
                        key_name = f"{node_name}_analysis"
                        partial[key_name] = update.get(key_name) if isinstance(update, dict) else None
                    yield f"data: {json.dumps({'type': 'stage', 'node': node_name, 'partial': partial})}\n\n"

            payload = _build_analyze_response(raw_input, resolved, merged_state, cached=False)
            save_analysis(resolved, payload)
            yield f"data: {json.dumps({'type': 'complete', 'data': payload})}\n\n"
        except ValueError as ve:
            yield f"data: {json.dumps({'type': 'error', 'detail': str(ve)})}\n\n"
        except Exception as e:
            _, detail = _classify_error(e)
            yield f"data: {json.dumps({'type': 'error', 'detail': detail})}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@router.get("/history")
async def analysis_history(limit: int = Query(30, ge=1, le=100)):
    """Return recent persisted stock analyses from SQLite."""
    return await run_in_threadpool(get_analysis_history, limit)


@router.post("/auth/register")
async def auth_register(request: AuthRequest):
    try:
        return await run_in_threadpool(register_user, request.email, request.password)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))


@router.post("/auth/login")
async def auth_login(request: AuthRequest):
    user = await run_in_threadpool(authenticate_user, request.email, request.password)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    return user


@router.get("/backtest")
async def backtest_symbol(symbol: str = Query(..., min_length=1), period: str = Query("1y")):
    """Run historical quantitative strategy backtest vs Buy & Hold and benchmark."""
    try:
        resolved = await run_in_threadpool(resolve_symbol, symbol.strip())
        target = resolved or symbol.strip().upper()
        return await run_in_threadpool(run_backtest, target, period)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))


@router.get("/peers")
async def sector_peers(symbol: str = Query(..., min_length=1)):
    """Return sector peer valuation comparison for a given symbol."""
    resolved = await run_in_threadpool(resolve_symbol, symbol.strip())
    target = resolved or symbol.strip().upper()
    return await run_in_threadpool(get_sector_peers, target)


@router.post("/portfolio")
async def portfolio_analysis(request: PortfolioRequest):
    """Analyze multi-stock portfolio risk, VaR, Sharpe, and correlation matrix."""
    try:
        holdings = [{"symbol": h.symbol, "weight": h.weight} for h in request.holdings]
        return await run_in_threadpool(analyze_portfolio, holdings)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))


@router.post("/chat")
async def consensus_chat(request: ChatRequest):
    """Answer follow-up questions grounded in the current stock analysis context."""
    def _ask():
        from langchain_core.prompts import ChatPromptTemplate
        llm = get_llm({"provider": request.provider, "api_key": request.api_key})
        prompt = ChatPromptTemplate.from_messages([
            (
                "system",
                "You are InvestIQ's Research Assistant. Answer the user's follow-up question concisely and accurately using ONLY the provided analysis context for {symbol}. Cite specific metrics or agent votes when relevant. Keep answers under 140 words."
            ),
            ("human", "Analysis Context:\n{context}\n\nUser Question: {question}"),
        ])
        chain = prompt | llm
        resp = chain.invoke({
            "symbol": request.symbol,
            "context": json.dumps(request.context)[:8000],
            "question": request.question,
        })
        content = resp.content
        if isinstance(content, list):
            content = content[0].get("text", "") if isinstance(content[0], dict) else str(content[0])
        return {"answer": str(content).strip()}

    try:
        return await run_in_threadpool(_ask)
    except Exception as e:
        code, detail = _classify_error(e)
        raise HTTPException(status_code=code, detail=detail)


@router.get("/alerts")
async def get_alerts():
    return await run_in_threadpool(list_alerts)


@router.post("/alerts")
async def add_alert(request: AlertRequest):
    return await run_in_threadpool(
        create_alert,
        request.symbol,
        request.alert_type,
        request.target_price,
        request.baseline_signal,
    )


@router.delete("/alerts/{alert_id}")
async def remove_alert(alert_id: int):
    await run_in_threadpool(delete_alert, alert_id)
    return {"deleted": alert_id}
