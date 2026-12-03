from dotenv import load_dotenv
load_dotenv()

from contextlib import asynccontextmanager
import threading
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api.endpoints import router as api_router
from app.orchestration.graph import get_sentiment_engine


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Pre-warm FinBERT in background so the first /api/analyze request doesn't pay load time
    threading.Thread(target=get_sentiment_engine, daemon=True).start()
    yield


app = FastAPI(
    title="InvestIQ API",
    description="Autonomous multi-agent financial consensus API",
    version="1.0.0",
    lifespan=lifespan,
)

# Configure CORS for frontend access
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"], # Vite dev servers
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix="/api")

@app.get("/health")
async def health_check():
    return {"status": "ok"}
