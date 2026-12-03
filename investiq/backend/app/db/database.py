import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import threading
import time
from typing import Any, Dict, List, Optional

_DB_LOCK = threading.Lock()
_TOKEN_SECRET = os.environ.get("INVESTIQ_AUTH_SECRET", "investiq-local-session-secret").encode("utf-8")


def _get_db_path() -> str:
    db_url = os.environ.get("DB_URL", "sqlite:///./investiq.db")
    if db_url.startswith("sqlite:///"):
        return db_url[len("sqlite:///"):]
    return db_url


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(_get_db_path(), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with _DB_LOCK:
        conn = _connect()
        try:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS analyses (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    symbol TEXT NOT NULL,
                    resolved_symbol TEXT NOT NULL,
                    final_signal TEXT NOT NULL,
                    confidence_score REAL NOT NULL,
                    price REAL,
                    currency TEXT NOT NULL,
                    response_json TEXT NOT NULL,
                    created_at REAL NOT NULL
                )
                """
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_analyses_symbol_time ON analyses (resolved_symbol, created_at DESC)"
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    email TEXT UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL,
                    salt TEXT NOT NULL,
                    created_at REAL NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS alerts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    symbol TEXT NOT NULL,
                    alert_type TEXT NOT NULL,
                    target_price REAL,
                    baseline_signal TEXT,
                    created_at REAL NOT NULL
                )
                """
            )
            conn.commit()
        finally:
            conn.close()


def get_cached_analysis(resolved_symbol: str, ttl_seconds: int = 900) -> Optional[Dict[str, Any]]:
    cutoff = time.time() - ttl_seconds
    with _DB_LOCK:
        conn = _connect()
        try:
            row = conn.execute(
                """
                SELECT response_json, created_at
                FROM analyses
                WHERE resolved_symbol = ? AND created_at >= ?
                ORDER BY created_at DESC
                LIMIT 1
                """,
                (resolved_symbol.upper(), cutoff),
            ).fetchone()
            if not row:
                return None
            payload = json.loads(row["response_json"])
            payload["cached"] = True
            return payload
        finally:
            conn.close()


def save_analysis(resolved_symbol: str, payload: Dict[str, Any]) -> None:
    price_hist = payload.get("price_history") or []
    last_price = price_hist[-1].get("close") if price_hist else None
    if last_price is None:
        last_price = (payload.get("fundamentals") or {}).get("currentPrice")
    currency = "₹" if resolved_symbol.upper().endswith((".NS", ".BO")) else "$"
    decision = payload.get("final_decision") or {}
    signal = str(decision.get("final_signal") or "HOLD").upper()
    confidence = float(decision.get("confidence_score") or 0.0)

    clean_payload = dict(payload)
    clean_payload["cached"] = False

    with _DB_LOCK:
        conn = _connect()
        try:
            conn.execute(
                """
                INSERT INTO analyses (
                    symbol, resolved_symbol, final_signal, confidence_score,
                    price, currency, response_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(payload.get("symbol") or resolved_symbol),
                    resolved_symbol.upper(),
                    signal,
                    confidence,
                    float(last_price) if last_price is not None else None,
                    currency,
                    json.dumps(clean_payload),
                    time.time(),
                ),
            )
            conn.commit()
        finally:
            conn.close()


def get_analysis_history(limit: int = 30) -> List[Dict[str, Any]]:
    with _DB_LOCK:
        conn = _connect()
        try:
            rows = conn.execute(
                """
                SELECT id, symbol, resolved_symbol, final_signal, confidence_score,
                       price, currency, created_at
                FROM analyses
                ORDER BY created_at DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            return [dict(r) for r in rows]
        finally:
            conn.close()


def _hash_password(password: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000
    ).hex()


def issue_session_token(email: str) -> str:
    exp = int(time.time()) + 86400 * 7
    payload = f"{email}:{exp}".encode("utf-8")
    sig = hmac.new(_TOKEN_SECRET, payload, hashlib.sha256).hexdigest()
    return f"{email}:{exp}:{sig}"


def register_user(email: str, password: str) -> Dict[str, Any]:
    clean_email = email.strip().lower()
    if not clean_email or "@" not in clean_email:
        raise ValueError("Please enter a valid email address.")
    if len(password) < 6:
        raise ValueError("Password must be at least 6 characters.")

    salt = secrets.token_hex(16)
    pw_hash = _hash_password(password, salt)
    now = time.time()

    with _DB_LOCK:
        conn = _connect()
        try:
            existing = conn.execute(
                "SELECT id FROM users WHERE email = ?", (clean_email,)
            ).fetchone()
            if existing:
                raise ValueError("An account with this email already exists.")
            conn.execute(
                "INSERT INTO users (email, password_hash, salt, created_at) VALUES (?, ?, ?, ?)",
                (clean_email, pw_hash, salt, now),
            )
            conn.commit()
        finally:
            conn.close()

    return {"email": clean_email, "token": issue_session_token(clean_email)}


def authenticate_user(email: str, password: str) -> Optional[Dict[str, Any]]:
    clean_email = email.strip().lower()
    with _DB_LOCK:
        conn = _connect()
        try:
            row = conn.execute(
                "SELECT email, password_hash, salt FROM users WHERE email = ?",
                (clean_email,),
            ).fetchone()
            if not row:
                return None
            computed = _hash_password(password, row["salt"])
            if not hmac.compare_digest(computed, row["password_hash"]):
                return None
            return {"email": row["email"], "token": issue_session_token(row["email"])}
        finally:
            conn.close()


def create_alert(symbol: str, alert_type: str, target_price: Optional[float] = None, baseline_signal: Optional[str] = None) -> Dict[str, Any]:
    sym = symbol.strip().upper()
    now = time.time()
    with _DB_LOCK:
        conn = _connect()
        try:
            cur = conn.execute(
                "INSERT INTO alerts (symbol, alert_type, target_price, baseline_signal, created_at) VALUES (?, ?, ?, ?, ?)",
                (sym, alert_type, target_price, baseline_signal, now),
            )
            conn.commit()
            return {
                "id": cur.lastrowid,
                "symbol": sym,
                "alert_type": alert_type,
                "target_price": target_price,
                "baseline_signal": baseline_signal,
                "created_at": now,
            }
        finally:
            conn.close()


def list_alerts() -> List[Dict[str, Any]]:
    with _DB_LOCK:
        conn = _connect()
        try:
            rows = conn.execute(
                "SELECT id, symbol, alert_type, target_price, baseline_signal, created_at FROM alerts ORDER BY created_at DESC"
            ).fetchall()
            alerts = [dict(r) for r in rows]
            for al in alerts:
                latest = conn.execute(
                    "SELECT final_signal, price FROM analyses WHERE resolved_symbol = ? ORDER BY created_at DESC LIMIT 1",
                    (al["symbol"],),
                ).fetchone()
                al["latest_signal"] = latest["final_signal"] if latest else None
                al["latest_price"] = latest["price"] if latest else None
                triggered = False
                if al["alert_type"] == "price_above" and al["target_price"] is not None and al["latest_price"] is not None:
                    triggered = al["latest_price"] >= al["target_price"]
                elif al["alert_type"] == "price_below" and al["target_price"] is not None and al["latest_price"] is not None:
                    triggered = al["latest_price"] <= al["target_price"]
                elif al["alert_type"] == "signal_flip" and al["baseline_signal"] and al["latest_signal"]:
                    triggered = al["latest_signal"] != al["baseline_signal"]
                al["triggered"] = triggered
            return alerts
        finally:
            conn.close()


def delete_alert(alert_id: int) -> None:
    with _DB_LOCK:
        conn = _connect()
        try:
            conn.execute("DELETE FROM alerts WHERE id = ?", (alert_id,))
            conn.commit()
        finally:
            conn.close()
