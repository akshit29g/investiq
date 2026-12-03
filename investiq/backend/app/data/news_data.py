import datetime
import html
import re
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from typing import Any, Dict, List, Optional, Tuple

try:
    from ddgs import DDGS
except ImportError:  # Fallback if legacy package is installed
    from duckduckgo_search import DDGS

from app.data.symbol_resolver import TICKER_NAMES

_HTTP_HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
_TAG_RE = re.compile(r"<[^>]+>")


def _clean_text(raw: Optional[str]) -> str:
    if not raw:
        return ""
    return _TAG_RE.sub(" ", html.unescape(raw)).strip()


def _resolve_query_terms(company_or_symbol: str) -> Tuple[Optional[str], str]:
    """Return (ticker_or_none, human_search_name) for news queries."""
    cleaned = company_or_symbol.strip()
    upper = cleaned.upper()
    if upper in TICKER_NAMES:
        return upper, TICKER_NAMES[upper]
    if upper.endswith((".NS", ".BO")):
        return upper, upper.rsplit(".", 1)[0]
    if " " not in cleaned and cleaned.isupper() and len(cleaned) <= 6:
        return upper, upper
    return None, cleaned


def _fetch_rss(url: str, source_name: str, max_results: int) -> List[Dict[str, Any]]:
    req = urllib.request.Request(url, headers=_HTTP_HEADERS)
    with urllib.request.urlopen(req, timeout=10) as resp:
        xml_bytes = resp.read()
    root = ET.fromstring(xml_bytes)
    articles: List[Dict[str, Any]] = []
    for item in root.findall(".//item")[:max_results]:
        title = _clean_text(item.findtext("title"))
        if not title:
            continue
        link = (item.findtext("link") or "").strip()
        summary = _clean_text(item.findtext("description"))
        pub_date = (item.findtext("pubDate") or "").strip() or datetime.datetime.now().isoformat()
        item_source = _clean_text(item.findtext("source")) or source_name
        articles.append({
            "headline": title,
            "source": item_source,
            "url": link,
            "summary": summary,
            "publication_time": pub_date,
        })
    return articles


class NewsDataAdapter:
    @staticmethod
    def get_company_news(company_name: str, max_results: int = 10, demo_mode: bool = False) -> List[Dict[str, Any]]:
        """
        Fetch live financial news for a ticker or company name.
        Tries Yahoo Finance RSS -> Google News RSS -> DuckDuckGo News before demo fallback.
        """
        if demo_mode:
            return NewsDataAdapter._get_demo_data(company_name)

        ticker, search_name = _resolve_query_terms(company_name)
        is_indian = bool(ticker and ticker.endswith((".NS", ".BO")))

        # 1. Yahoo Finance RSS (best for US/global tickers; Indian tickers use Google News IN below)
        if ticker and not is_indian:
            yahoo_url = (
                "https://feeds.finance.yahoo.com/rss/2.0/headline"
                f"?s={urllib.parse.quote(ticker)}&region=US&lang=en-US"
            )
            try:
                articles = _fetch_rss(yahoo_url, "Yahoo Finance RSS", max_results)
                if articles:
                    return articles
            except Exception as e:
                print(f"Yahoo RSS failed for {ticker}: {e}")

        # 2. Google News RSS (works reliably for both US and Indian stocks)
        gl, ceid = ("IN", "IN:en") if is_indian else ("US", "US:en")
        gnews_query = urllib.parse.quote_plus(f"{search_name} stock")
        gnews_url = f"https://news.google.com/rss/search?q={gnews_query}&hl=en-{gl}&gl={gl}&ceid={ceid}"
        try:
            articles = _fetch_rss(gnews_url, "Google News RSS", max_results)
            if articles:
                return articles
        except Exception as e:
            print(f"Google News RSS failed for {search_name}: {e}")

        # 3. DuckDuckGo News fallback
        try:
            with DDGS() as ddgs:
                results = list(ddgs.news(f"{search_name} stock", max_results=max_results))
                if results:
                    formatted_news: List[Dict[str, Any]] = []
                    for result in results:
                        formatted_news.append({
                            "headline": result.get("title", ""),
                            "source": result.get("source") or "DuckDuckGo News",
                            "url": result.get("url") or result.get("href", ""),
                            "summary": result.get("body", ""),
                            "publication_time": result.get("date") or datetime.datetime.now().isoformat(),
                        })
                    return formatted_news
        except Exception as e:
            print(f"Error fetching DuckDuckGo news for {company_name}: {e}")

        print(f"No live news results for {company_name}. Falling back to demo mode.")
        return NewsDataAdapter._get_demo_data(company_name)

    @staticmethod
    def _get_demo_data(company_name: str) -> List[Dict[str, Any]]:
        return [{
            "headline": f"[DEMO MODE] {company_name} quarterly update shows resilience",
            "source": "Demo Dataset",
            "url": "https://demo.investiq.local/news",
            "summary": f"This is mock demo data for {company_name} due to API unavailability.",
            "publication_time": datetime.datetime.now().isoformat()
        }]
