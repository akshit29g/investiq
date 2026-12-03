import os
from langchain_core.prompts import ChatPromptTemplate
from .state import AgentState
from .llm_factory import get_llm
import json


def fundamental_agent(state: AgentState) -> dict:
    """Analyzes the company fundamentals and generates a fundamental signal."""
    llm = get_llm(state)
    
    prompt = ChatPromptTemplate.from_messages([
        ("system", "You are an expert Fundamental Analyst. Analyze the company financials (P/E, forward P/E, revenue/earnings growth, profit/operating margins, ROE, Debt-to-Equity, Free Cash Flow) alongside Wall Street consensus (recommendationKey, targetMeanPrice vs currentPrice, numberOfAnalystOpinions). Note that temporary negative Free Cash Flow at high-growth mega-cap firms may reflect heavy CapEx reinvestment rather than financial distress—weigh growth, margins, balance sheet health, valuation, and analyst upside together. Provide a trading signal (BUY/HOLD/SELL) with concise reasoning. Your output must be valid JSON with keys: 'signal' and 'reasoning'."),
        ("human", "Symbol: {symbol}\nFundamentals: {fundamentals}")
    ])
    
    chain = prompt | llm
    response = chain.invoke({
        "symbol": state.get("symbol"),
        "fundamentals": json.dumps(state.get("fundamentals", {}))
    })
    
    try:
        content = response.content
        if isinstance(content, list):
            content = content[0].get("text", "") if isinstance(content[0], dict) else str(content[0])
        elif not isinstance(content, str):
            content = str(content)
            
        content = content.strip()
        if content.startswith("```json"):
            content = content[7:-3].strip()
        elif content.startswith("```"):
            content = content[3:-3].strip()
        analysis = json.loads(content)
    except Exception as e:
        analysis = {"signal": "HOLD", "reasoning": f"Failed to parse LLM output: {e}"}
        
    return {"fundamental_analysis": analysis}
