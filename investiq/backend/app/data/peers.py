import statistics
from typing import Any, Dict, List
from app.data.market_data import MarketDataAdapter

_PEER_GROUPS: List[List[str]] = [
    ["AAPL", "MSFT", "GOOGL", "AMZN", "META"],
    ["NVDA", "AMD", "AVGO", "INTC", "QCOM"],
    ["TSLA", "GM", "F", "RIVN"],
    ["JPM", "BAC", "GS", "MS"],
    ["TCS.NS", "INFY.NS", "WIPRO.NS", "HCLTECH.NS"],
    ["RELIANCE.NS", "ONGC.NS", "IOC.NS", "BPCL.NS"],
    ["HDFCBANK.NS", "ICICIBANK.NS", "SBIN.NS", "KOTAKBANK.NS"],
    ["M&M.NS", "MARUTI.NS", "BAJAJ-AUTO.NS", "EICHERMOT.NS"],
]


def _pick_peer_symbols(symbol: str) -> List[str]:
    upper = symbol.upper()
    for group in _PEER_GROUPS:
        if upper in group:
            return [upper] + [s for s in group if s != upper][:3]
    if upper.endswith((".NS", ".BO")):
        return [upper, "RELIANCE.NS", "TCS.NS", "HDFCBANK.NS"][:4]
    return [upper, "AAPL", "MSFT", "NVDA"][:4]


def get_sector_peers(symbol: str) -> Dict[str, Any]:
    """Fetch comparative fundamental multiples for the target symbol and 3 sector peers."""
    tickers = _pick_peer_symbols(symbol)
    rows: List[Dict[str, Any]] = []
    for sym in tickers:
        info = MarketDataAdapter.get_fundamentals(sym)
        if not info:
            continue
        rows.append({
            "symbol": sym,
            "is_target": sym == symbol.upper(),
            "currentPrice": info.get("currentPrice"),
            "trailingPE": info.get("trailingPE"),
            "marketCap": info.get("marketCap"),
            "revenueGrowth": info.get("revenueGrowth"),
            "profitMargins": info.get("profitMargins"),
            "returnOnEquity": info.get("returnOnEquity"),
        })

    def _median(key: str):
        vals = [r[key] for r in rows if isinstance(r.get(key), (int, float))]
        return round(float(statistics.median(vals)), 4) if vals else None

    return {
        "symbol": symbol.upper(),
        "peers": rows,
        "medians": {
            "trailingPE": _median("trailingPE"),
            "revenueGrowth": _median("revenueGrowth"),
            "profitMargins": _median("profitMargins"),
            "returnOnEquity": _median("returnOnEquity"),
        },
    }
