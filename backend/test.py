import os
import sqlite3
from pathlib import Path
from pydantic import BaseModel
from pydantic_ai import Agent
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.providers.openai import OpenAIProvider
from dotenv import load_dotenv

load_dotenv(dotenv_path=Path(__file__).parent / ".env.local")

api_key = os.getenv("DEEPSEEK_API_KEY") or os.getenv("DEEPSEEK_KEY") or ""
base_url = os.getenv("DEEPSEEK_BASE_URL") or "https://api.deepseek.com/v1"

conn = sqlite3.connect("./data.db")
cur = conn.cursor()
cur.execute("SELECT friend_name,sender,content,time_text FROM chat_history WHERE friend_name=? ORDER BY id DESC", ("王汉臣",))
rows = cur.fetchall()

class TopicItem(BaseModel):
    key: str
    count: int

class OpinionAnalysis(BaseModel):
    total: int
    positive: int
    negative: int
    neutral: int
    sentiment_label: str
    topics: list[TopicItem]
    warnings: list[str]

provider = OpenAIProvider(base_url=base_url, api_key=api_key)
agent = Agent(
    model=OpenAIChatModel("deepseek-chat", provider=provider),
    output_type=OpinionAnalysis,
    system_prompt="你是一名中文舆情分析助手，请根据聊天记录统计正负中性数量、提取主题并给出风险预警，返回结构化结果。",
)

content_lines = []
for r in rows:
    content_lines.append(f"{r[1]}: {r[2]}")
joined = "\n".join(content_lines)

msg = f"分析以下聊天记录，返回总数、positive、negative、neutral、sentiment_label（正面/中性/负面）、topics列表（key与count）、warnings列表：\n\n{joined}"
result = agent.run_sync(msg)
print(result.output.model_dump())
