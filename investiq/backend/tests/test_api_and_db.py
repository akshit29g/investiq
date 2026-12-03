import os
import tempfile
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient

from app.main import app
from app.db import database
from app.agents.llm_factory import get_llm

client = TestClient(app)


class TestInvestIQBackend(unittest.TestCase):
    def test_health_endpoint(self):
        resp = client.get("/health")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json(), {"status": "ok"})

    def test_sqlite_cache_and_history(self):
        with tempfile.TemporaryDirectory() as tmp:
            db_file = os.path.join(tmp, "test_investiq.db")
            with patch.dict(os.environ, {"DB_URL": f"sqlite:///{db_file}"}):
                database.init_db()
                sample_payload = {
                    "symbol": "AAPL",
                    "resolved_symbol": "AAPL",
                    "final_decision": {"final_signal": "BUY", "confidence_score": 0.82, "reasoning": "Strong."},
                    "price_history": [{"date": "2026-12-01", "close": 225.5}],
                    "risk_metrics": {},
                    "sentiment_scores": {},
                    "cited_news": [],
                }
                database.save_analysis("AAPL", sample_payload)

                cached = database.get_cached_analysis("AAPL", ttl_seconds=900)
                self.assertIsNotNone(cached)
                self.assertTrue(cached["cached"])
                self.assertEqual(cached["final_decision"]["final_signal"], "BUY")

                history = database.get_analysis_history(limit=10)
                self.assertEqual(len(history), 1)
                self.assertEqual(history[0]["resolved_symbol"], "AAPL")

    def test_auth_register_and_login(self):
        with tempfile.TemporaryDirectory() as tmp:
            db_file = os.path.join(tmp, "test_auth.db")
            with patch.dict(os.environ, {"DB_URL": f"sqlite:///{db_file}"}):
                database.init_db()
                reg = client.post("/api/auth/register", json={"email": "analyst@investiq.io", "password": "secret123"})
                self.assertEqual(reg.status_code, 200)
                self.assertEqual(reg.json()["email"], "analyst@investiq.io")
                self.assertIn("token", reg.json())

                login_ok = client.post("/api/auth/login", json={"email": "analyst@investiq.io", "password": "secret123"})
                self.assertEqual(login_ok.status_code, 200)

                login_bad = client.post("/api/auth/login", json={"email": "analyst@investiq.io", "password": "wrong"})
                self.assertEqual(login_bad.status_code, 401)

    def test_analyze_endpoint_with_mocked_workflow(self):
        with tempfile.TemporaryDirectory() as tmp:
            db_file = os.path.join(tmp, "test_analyze.db")
            with patch.dict(os.environ, {"DB_URL": f"sqlite:///{db_file}"}):
                database.init_db()
                mock_graph_output = {
                    "final_decision": {"final_signal": "HOLD", "confidence_score": 0.65, "reasoning": "Balanced."},
                    "quant_analysis": {"signal": "BUY", "reasoning": "MACD cross"},
                    "fundamental_analysis": {"signal": "HOLD", "reasoning": "Fair P/E"},
                    "sentiment_analysis": {"signal": "HOLD", "reasoning": "Neutral news"},
                    "risk_analysis": {"signal": "BUY", "reasoning": "Low vol"},
                    "price_history": [{"date": "2026-12-01", "close": 150.0, "volume": 1000}],
                    "risk_metrics": {"volatility_annualized": 0.25},
                    "sentiment_scores": {"overall_sentiment": "NEUTRAL", "confidence": 0.8},
                    "cited_news": [],
                    "fundamentals": {"trailingPE": 25.0},
                    "technical_indicators": {"RSI_14": 52.0},
                    "benchmark_symbol": "^GSPC",
                    "benchmark_name": "S&P 500",
                    "news_data": [],
                }

                with patch("app.api.endpoints.resolve_symbol", return_value="MSFT"), \
                     patch("app.api.endpoints.workflow.invoke", return_value=mock_graph_output) as mock_invoke:
                    resp1 = client.post("/api/analyze", json={"symbol": "Microsoft"})
                    self.assertEqual(resp1.status_code, 200)
                    self.assertEqual(resp1.json()["resolved_symbol"], "MSFT")
                    self.assertFalse(resp1.json()["cached"])
                    self.assertEqual(mock_invoke.call_count, 1)

                    resp2 = client.post("/api/analyze", json={"symbol": "Microsoft"})
                    self.assertEqual(resp2.status_code, 200)
                    self.assertTrue(resp2.json()["cached"])
                    self.assertEqual(mock_invoke.call_count, 1)

    def test_groq_ui_provider_branch(self):
        llm = get_llm({"provider": "groq", "api_key": "gsk_test_dummy_key"})
        self.assertIsNotNone(llm)


if __name__ == "__main__":
    unittest.main()
