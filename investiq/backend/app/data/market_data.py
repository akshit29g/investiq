import yfinance as yf
import pandas as pd
from typing import Dict, Any, Optional

class MarketDataAdapter:
    @staticmethod
    def get_historical_data(symbol: str, period: str = "1y", interval: str = "1d") -> Optional[pd.DataFrame]:
        """
        Fetch historical OHLCV data for a given symbol (e.g., 'RELIANCE.NS').
        """
        try:
            ticker = yf.Ticker(symbol)
            df = ticker.history(period=period, interval=interval)
            if df.empty:
                return None
            return df
        except Exception as e:
            print(f"Error fetching historical data for {symbol}: {e}")
            return None

    @staticmethod
    def _first_row(df: Optional[pd.DataFrame], keys: list[str], col_idx: int = 0) -> Optional[float]:
        if df is None or df.empty or df.shape[1] <= col_idx:
            return None
        for k in keys:
            if k in df.index:
                val = df.loc[k].iloc[col_idx]
                if pd.notna(val):
                    return float(val)
        return None

    @staticmethod
    def get_fundamentals(symbol: str) -> Dict[str, Any]:
        """
        Fetch fundamental data for a given symbol, with automatic fallback to
        fast_info and financial statements when ticker.info is rate-limited.
        """
        ticker = yf.Ticker(symbol)
        info: Dict[str, Any] = {}
        try:
            info = ticker.info or {}
        except Exception as e:
            print(f"ticker.info failed for {symbol}: {e}")

        data: Dict[str, Any] = {
            "symbol": symbol,
            "currentPrice": info.get("currentPrice") or info.get("regularMarketPrice"),
            "targetMeanPrice": info.get("targetMeanPrice"),
            "recommendationKey": info.get("recommendationKey"),
            "numberOfAnalystOpinions": info.get("numberOfAnalystOpinions"),
            "marketCap": info.get("marketCap"),
            "trailingPE": info.get("trailingPE"),
            "forwardPE": info.get("forwardPE"),
            "priceToBook": info.get("priceToBook"),
            "debtToEquity": info.get("debtToEquity"),
            "freeCashflow": info.get("freeCashflow"),
            "revenueGrowth": info.get("revenueGrowth"),
            "earningsGrowth": info.get("earningsGrowth"),
            "profitMargins": info.get("profitMargins"),
            "operatingMargins": info.get("operatingMargins"),
            "returnOnEquity": info.get("returnOnEquity"),
            "dividendYield": info.get("dividendYield"),
        }

        # Fallback 1: fast_info (uses chart endpoint, rarely blocked on cloud IPs)
        if data["currentPrice"] is None or data["marketCap"] is None:
            try:
                fi = ticker.fast_info
                if data["currentPrice"] is None and fi.get("lastPrice"):
                    data["currentPrice"] = round(float(fi["lastPrice"]), 2)
                if data["marketCap"] is None and fi.get("marketCap"):
                    data["marketCap"] = float(fi["marketCap"])
            except Exception as e:
                print(f"fast_info failed for {symbol}: {e}")

        # Fallback 2: Financial statements when ticker.info ratios are missing
        needs_ratios = any(
            data[k] is None
            for k in ("trailingPE", "revenueGrowth", "profitMargins", "returnOnEquity", "freeCashflow")
        )
        if needs_ratios:
            try:
                inc = ticker.income_stmt
                bs = ticker.balance_sheet
                cf = ticker.cashflow

                rev_cur = MarketDataAdapter._first_row(inc, ["Total Revenue", "Operating Revenue"], 0)
                rev_prev = MarketDataAdapter._first_row(inc, ["Total Revenue", "Operating Revenue"], 1)
                op_inc = MarketDataAdapter._first_row(inc, ["Operating Income", "EBIT"], 0)
                net_inc = MarketDataAdapter._first_row(inc, ["Net Income", "Net Income Common Stockholders"], 0)
                net_prev = MarketDataAdapter._first_row(inc, ["Net Income", "Net Income Common Stockholders"], 1)
                equity = MarketDataAdapter._first_row(bs, ["Stockholders Equity", "Total Equity Gross Minority Interest"], 0)
                debt = MarketDataAdapter._first_row(bs, ["Total Debt", "Long Term Debt"], 0)
                fcf = MarketDataAdapter._first_row(cf, ["Free Cash Flow"], 0)

                if data["revenueGrowth"] is None and rev_cur and rev_prev and rev_prev != 0:
                    data["revenueGrowth"] = round((rev_cur - rev_prev) / abs(rev_prev), 4)
                if data["earningsGrowth"] is None and net_inc is not None and net_prev and net_prev != 0:
                    data["earningsGrowth"] = round((net_inc - net_prev) / abs(net_prev), 4)
                if data["profitMargins"] is None and net_inc is not None and rev_cur:
                    data["profitMargins"] = round(net_inc / rev_cur, 4)
                if data["operatingMargins"] is None and op_inc is not None and rev_cur:
                    data["operatingMargins"] = round(op_inc / rev_cur, 4)
                if data["returnOnEquity"] is None and net_inc is not None and equity and equity != 0:
                    data["returnOnEquity"] = round(net_inc / equity, 4)
                if data["trailingPE"] is None and data["marketCap"] and net_inc and net_inc > 0:
                    data["trailingPE"] = round(data["marketCap"] / net_inc, 2)
                if data["priceToBook"] is None and data["marketCap"] and equity and equity > 0:
                    data["priceToBook"] = round(data["marketCap"] / equity, 2)
                if data["debtToEquity"] is None and debt is not None and equity and equity > 0:
                    data["debtToEquity"] = round((debt / equity) * 100, 2)
                if data["freeCashflow"] is None and fcf is not None:
                    data["freeCashflow"] = fcf
            except Exception as e:
                print(f"Statement fallback failed for {symbol}: {e}")

        # Fallback 3: Analyst price targets & recommendations summary
        if data["targetMeanPrice"] is None:
            try:
                targets = ticker.analyst_price_targets
                if isinstance(targets, dict) and targets.get("mean") is not None:
                    data["targetMeanPrice"] = round(float(targets["mean"]), 2)
            except Exception as e:
                print(f"analyst_price_targets failed for {symbol}: {e}")

        if data["recommendationKey"] is None or data["numberOfAnalystOpinions"] is None:
            try:
                recs = ticker.recommendations_summary
                if recs is not None and not recs.empty:
                    row = recs.iloc[0]
                    sb = int(row.get("strongBuy", 0) or 0)
                    b = int(row.get("buy", 0) or 0)
                    h = int(row.get("hold", 0) or 0)
                    s = int(row.get("sell", 0) or 0)
                    ss = int(row.get("strongSell", 0) or 0)
                    total = sb + b + h + s + ss
                    if total > 0:
                        if data["numberOfAnalystOpinions"] is None:
                            data["numberOfAnalystOpinions"] = total
                        if data["recommendationKey"] is None:
                            bullish = sb + b
                            bearish = s + ss
                            if sb > b and bullish > h + bearish:
                                data["recommendationKey"] = "strong_buy"
                            elif bullish >= h and bullish > bearish:
                                data["recommendationKey"] = "buy"
                            elif bearish > bullish and bearish >= h:
                                data["recommendationKey"] = "sell"
                            else:
                                data["recommendationKey"] = "hold"
            except Exception as e:
                print(f"recommendations_summary failed for {symbol}: {e}")

        return data
