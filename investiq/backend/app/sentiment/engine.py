import re
from typing import Any, Dict, List

try:
    from transformers import AutoModelForSequenceClassification, AutoTokenizer, pipeline
    _HAS_TRANSFORMERS = True
except ImportError:
    _HAS_TRANSFORMERS = False

_POSITIVE_TERMS = {
    "beat", "beats", "surge", "surges", "soar", "soars", "rally", "rallies",
    "gain", "gains", "growth", "profit", "profits", "upgrade", "upgrades",
    "bullish", "outperform", "buy", "strong", "record", "expansion", "launch",
    "unveils", "partnership", "dividend", "buyback", "boom", "rebound", "breakout",
}
_NEGATIVE_TERMS = {
    "miss", "misses", "drop", "drops", "plunge", "plunges", "fall", "falls",
    "loss", "losses", "decline", "downgrade", "downgrades", "bearish", "sell",
    "weak", "lawsuit", "protest", "probe", "investigation", "debt", "cut", "cuts",
    "warning", "layoff", "layoffs", "slump", "crash", "risk", "riskiest", "delay",
}
_WORD_RE = re.compile(r"[a-zA-Z]+")


def _lexicon_sentiment(text: str) -> Dict[str, Any]:
    tokens = _WORD_RE.findall(text.lower())
    pos_hits = sum(1 for t in tokens if t in _POSITIVE_TERMS)
    neg_hits = sum(1 for t in tokens if t in _NEGATIVE_TERMS)
    diff = pos_hits - neg_hits
    total = pos_hits + neg_hits

    if diff > 0:
        conf = min(0.92, 0.60 + 0.08 * diff)
        return {"label": "positive", "score": round(conf, 4)}
    if diff < 0:
        conf = min(0.92, 0.60 + 0.08 * abs(diff))
        return {"label": "negative", "score": round(conf, 4)}
    conf = 0.78 if total == 0 else 0.65
    return {"label": "neutral", "score": round(conf, 4)}


class SentimentEngine:
    def __init__(self, model_name: str = "ProsusAI/finbert"):
        """
        Initialize sentiment analysis pipeline.
        Uses ProsusAI/finbert when transformers is installed, otherwise falls back
        to a lightweight financial lexicon scorer (zero-RAM for free-tier deploys).
        """
        self.nlp = None
        if not _HAS_TRANSFORMERS:
            return

        try:
            try:
                self.tokenizer = AutoTokenizer.from_pretrained(model_name)
                self.model = AutoModelForSequenceClassification.from_pretrained(model_name)
            except Exception:
                self.tokenizer = AutoTokenizer.from_pretrained(model_name, token=False)
                self.model = AutoModelForSequenceClassification.from_pretrained(model_name, token=False)
            self.nlp = pipeline("sentiment-analysis", model=self.model, tokenizer=self.tokenizer)
        except Exception as e:
            print(f"Error loading sentiment model: {e}")
            self.nlp = None

    def analyze_news(self, news_articles: List[Dict[str, str]]) -> List[Dict[str, Any]]:
        """
        Analyze a list of news articles and return per-article sentiment labels & scores.
        """
        if not news_articles:
            return []

        results = []
        for article in news_articles:
            text = (article.get("headline", "") + " " + article.get("summary", "")).strip()
            if not text:
                continue

            try:
                if self.nlp is not None:
                    sentiment = self.nlp(text[:2000])[0]
                else:
                    sentiment = _lexicon_sentiment(text)
                results.append({
                    "article": article,
                    "sentiment_label": sentiment["label"],
                    "sentiment_score": sentiment["score"],
                })
            except Exception as e:
                print(f"Error analyzing article: {e}")

        return results

    def get_aggregate_sentiment(self, sentiment_results: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Calculate aggregate sentiment from a list of analyzed articles.
        """
        if not sentiment_results:
            return {
                "overall_sentiment": "NEUTRAL",
                "confidence": 0.0,
                "positive_count": 0,
                "negative_count": 0,
                "neutral_count": 0,
            }

        counts = {"positive": 0, "negative": 0, "neutral": 0}
        total_score = 0.0

        for res in sentiment_results:
            label = str(res["sentiment_label"]).lower()
            if label in counts:
                counts[label] += 1
            total_score += float(res["sentiment_score"])

        avg_confidence = total_score / len(sentiment_results)

        if counts["positive"] > counts["negative"] and counts["positive"] >= counts["neutral"]:
            overall = "POSITIVE"
        elif counts["negative"] > counts["positive"] and counts["negative"] >= counts["neutral"]:
            overall = "NEGATIVE"
        else:
            overall = "NEUTRAL"

        return {
            "overall_sentiment": overall,
            "confidence": avg_confidence,
            "positive_count": counts["positive"],
            "negative_count": counts["negative"],
            "neutral_count": counts["neutral"],
        }
