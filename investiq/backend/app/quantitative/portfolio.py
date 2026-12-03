import numpy as np
import pandas as pd
import yfinance as yf
from typing import Any, Dict, List


def analyze_portfolio(holdings: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Compute portfolio-level return, annualized volatility, Sharpe ratio,
    95% Historical VaR, diversification score, and pairwise correlation matrix.
    """
    if not holdings or len(holdings) < 2:
        raise ValueError("Please provide at least 2 holdings to analyze a portfolio.")

    symbols = [str(h["symbol"]).strip().upper() for h in holdings]
    raw_weights = np.array([float(h["weight"]) for h in holdings], dtype=float)
    if np.any(raw_weights < 0) or raw_weights.sum() <= 0:
        raise ValueError("Weights must be positive and sum to a value greater than 0.")
    weights = raw_weights / raw_weights.sum()

    df = yf.download(symbols, period="1y", interval="1d", group_by="ticker", progress=False, threads=False)
    closes = pd.DataFrame()
    for sym in symbols:
        if sym in df and "Close" in df[sym]:
            closes[sym] = df[sym]["Close"]
        elif "Close" in df and len(symbols) == 1:
            closes[sym] = df["Close"]

    closes = closes.dropna(how="any")
    if closes.empty or len(closes) < 20 or len(closes.columns) < 2:
        raise ValueError("Could not fetch overlapping 1Y price history for the selected tickers.")

    valid_cols = list(closes.columns)
    col_indices = [symbols.index(c) for c in valid_cols]
    w = weights[col_indices]
    w = w / w.sum()

    returns = closes.pct_change().dropna()
    port_daily = returns.dot(w)

    ann_return = float(port_daily.mean() * 252)
    ann_vol = float(port_daily.std() * np.sqrt(252))
    sharpe = float(ann_return / ann_vol) if ann_vol > 1e-9 else 0.0
    var_95 = float(np.percentile(port_daily, 5))

    # Diversification ratio = weighted avg individual vol / portfolio vol
    indiv_vols = returns.std() * np.sqrt(252)
    weighted_indiv_vol = float(np.dot(w, indiv_vols.values))
    div_ratio = float(weighted_indiv_vol / ann_vol) if ann_vol > 1e-9 else 1.0

    corr_df = returns.corr().round(3)
    correlation_matrix = {
        "symbols": valid_cols,
        "matrix": [[float(corr_df.loc[r, c]) for c in valid_cols] for r in valid_cols],
    }

    # Normalized 1Y portfolio cumulative growth curve
    cum_port = ((1.0 + port_daily).cumprod() - 1.0) * 100
    equity_curve = [
        {
            "date": idx.strftime("%Y-%m-%d") if hasattr(idx, "strftime") else str(idx)[:10],
            "return_pct": round(float(val), 2),
        }
        for idx, val in cum_port.items()
    ]

    return {
        "holdings": [{"symbol": sym, "weight_pct": round(float(wt * 100), 1)} for sym, wt in zip(valid_cols, w)],
        "annualized_return_pct": round(ann_return * 100, 2),
        "annualized_volatility_pct": round(ann_vol * 100, 2),
        "sharpe_ratio": round(sharpe, 2),
        "historical_var_95_pct": round(var_95 * 100, 2),
        "diversification_ratio": round(div_ratio, 2),
        "correlation_matrix": correlation_matrix,
        "equity_curve": equity_curve,
    }
