import numpy as np
import pandas as pd
from typing import Any, Dict, List
from app.data.market_data import MarketDataAdapter
from app.quantitative.indicators import QuantitativeEngine


def run_backtest(symbol: str, period: str = "1y") -> Dict[str, Any]:
    """
    Simulate a no-lookahead quantitative trend + momentum strategy over historical daily bars
    and compare against Buy & Hold and the regional benchmark (^NSEI or ^GSPC).
    """
    df = MarketDataAdapter.get_historical_data(symbol, period=period, interval="1d")
    if df is None or df.empty or len(df) < 30:
        raise ValueError(f"Insufficient historical data to backtest {symbol}.")

    qdf = QuantitativeEngine.calculate_indicators(df)
    is_indian = symbol.upper().endswith((".NS", ".BO"))
    bench_sym = "^NSEI" if is_indian else "^GSPC"
    bench_name = "NIFTY 50" if is_indian else "S&P 500"
    bench_df = MarketDataAdapter.get_historical_data(bench_sym, period=period, interval="1d")

    bench_map: Dict[str, float] = {}
    if bench_df is not None and not bench_df.empty and "Close" in bench_df:
        for idx, row in bench_df.iterrows():
            c = row.get("Close")
            if pd.notna(c):
                d_str = idx.strftime("%Y-%m-%d") if hasattr(idx, "strftime") else str(idx)[:10]
                bench_map[d_str] = float(c)

    close = qdf["Close"].astype(float)
    daily_ret = close.pct_change().fillna(0.0)

    # Generate daily position signal (1 = long, 0 = cash) without lookahead bias
    bullish_trend = (qdf["SMA_20"] > qdf["SMA_50"]).fillna(False)
    bullish_mom = (qdf["MACD"] > qdf["MACD_Signal"]).fillna(False)
    not_overbought = (qdf["RSI_14"] < 75).fillna(True)

    raw_signal = ((bullish_trend | bullish_mom) & not_overbought).astype(int)
    position = raw_signal.shift(1).fillna(0).astype(int)

    strat_ret = position * daily_ret
    strat_cum = (1.0 + strat_ret).cumprod() - 1.0
    bh_cum = (1.0 + daily_ret).cumprod() - 1.0

    # Metrics
    total_strat_pct = round(float(strat_cum.iloc[-1] * 100), 2)
    total_bh_pct = round(float(bh_cum.iloc[-1] * 100), 2)

    strat_std = float(strat_ret.std())
    sharpe = round(float((strat_ret.mean() / strat_std) * np.sqrt(252)), 2) if strat_std > 1e-9 else 0.0

    equity = 1.0 + strat_cum
    rolling_max = equity.cummax()
    drawdown = (equity - rolling_max) / rolling_max
    max_dd_pct = round(float(drawdown.min() * 100), 2)

    active_days = strat_ret[position == 1]
    win_rate = round(float((active_days > 0).mean() * 100), 1) if len(active_days) > 0 else 0.0
    trades_count = int((position.diff().abs() == 1).sum())

    # Align benchmark cumulative %
    curve: List[Dict[str, Any]] = []
    first_bench = None
    last_bench = None
    for idx in qdf.index:
        d_str = idx.strftime("%Y-%m-%d") if hasattr(idx, "strftime") else str(idx)[:10]
        if d_str in bench_map:
            last_bench = bench_map[d_str]
            if first_bench is None:
                first_bench = last_bench
        bench_pct = (
            round(((last_bench - first_bench) / first_bench) * 100, 2)
            if first_bench and last_bench
            else None
        )
        curve.append({
            "date": d_str,
            "strategy_pct": round(float(strat_cum.loc[idx] * 100), 2),
            "buy_hold_pct": round(float(bh_cum.loc[idx] * 100), 2),
            "benchmark_pct": bench_pct,
        })

    return {
        "symbol": symbol.upper(),
        "benchmark_name": bench_name,
        "total_return_pct": total_strat_pct,
        "buy_hold_return_pct": total_bh_pct,
        "sharpe_ratio": sharpe,
        "max_drawdown_pct": max_dd_pct,
        "win_rate_pct": win_rate,
        "trades_count": trades_count,
        "equity_curve": curve,
    }
