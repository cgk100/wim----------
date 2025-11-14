from venv import logger
from fastapi import FastAPI, Body
from fastapi.middleware.cors import CORSMiddleware
import os
import sqlite3
from typing import List, Dict, Any
import logging
from pathlib import Path
from pydantic import BaseModel
from pydantic_ai import Agent
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.providers.openai import OpenAIProvider
from dotenv import load_dotenv

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)

logger=logging.getLogger(__name__)


DB_PATH = os.path.join(os.path.dirname(__file__), "data.db")
load_dotenv(dotenv_path=Path(__file__).parent / ".env.local")


def get_conn() -> sqlite3.Connection:
    # 设置 row_factory 便于字典化取值
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


app = FastAPI(title="WIM Backend", version="0.1.0")

# CORS：允许前端开发端口访问
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> Dict[str, Any]:
    ok = os.path.exists(DB_PATH)
    return {"ok": ok, "db": DB_PATH}


@app.get("/friends")
def get_friends() -> List[Dict[str, Any]]:
    """从 SQLite friends_info 表读取好友列表。

    返回字段尽量贴近前端预期：
    - id: 主键
    - name: 展示名称（优先备注，其次昵称）
    - uid: 微信号
    - local: 地区
    - phone: 电话
    """
    conn = get_conn()
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT id, nickname, wechat_id, region, remark, phone FROM friends_info"
        )
        rows = cur.fetchall()
        result: List[Dict[str, Any]] = []
        for r in rows:
            # print(nickname)
            nickname = (r["nickname"] or "").strip()
            remark = (r["remark"] or "").strip()
            name = remark if remark else nickname
            result.append(
                {
                    "id": r["id"],
                    "name": name,
                    "uid": (r["wechat_id"] or "").strip(),
                    "local": (r["region"] or "").strip(),
                    "phone": (r["phone"] or "").strip(),
                }
            )
        # 按名称排序
        result.sort(key=lambda x: x["name"])
        return result
    finally:
        conn.close()


@app.get("/groups")
def get_groups() -> List[Dict[str, Any]]:
    """从 SQLite groups_info 表读取群聊列表。

    返回字段：
    - id
    - name: 群聊名称
    - member_count: 群聊人数
    """
    conn = get_conn()
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT id, group_name, member_count FROM groups_info"
        )
        rows = cur.fetchall()
        result: List[Dict[str, Any]] = []
        for r in rows:
            result.append(
                {
                    "id": r["id"],
                    "name": (r["group_name"] or "").strip(),
                    "member_count": int(r["member_count"] or 0),
                }
            )
        result.sort(key=lambda x: x["name"])
        return result
    finally:
        conn.close()

@app.post("/api/sync-contacts")
def api_sync_contacts(payload: Dict[str, Any] = Body(...)) -> Dict[str, Any]:
    try:
        clear_raw = payload.get("clear")
        clear = bool(clear_raw) if clear_raw is not None else True
        try:
            from main import sync_contacts  # type: ignore
        except Exception as e:
            return {"success": False, "error": f"import error: {e}"}
        result = sync_contacts(clear=clear)
        return {"success": True, **result}
    except Exception as e:
        return {"success": False, "error": str(e)}


# 聊天历史接口（从数据库读取），供前端点击好友时调用
@app.post("/api/get-chat-history")
def api_get_chat_history(payload: Dict[str, Any] = Body(...)) -> Dict[str, Any]:
    """
    请求体：{ friendName: string, friendId?: number, number?: int, order?: "asc"|"desc" }
    返回：{ success: bool, history: list, total: int, friend_id?: number, used_nickname?: string }
    说明：仅从 SQLite 的 chat_history 表读取数据，不进行抓取或写入。
    """
    try:
        friend_name = str(payload.get("friendName") or "").strip()
        friend_id = payload.get("friendId")
        if not friend_name and not friend_id:
            return {"success": False, "error": "friendName or friendId is required"}

        number_raw = payload.get("number")
        try:
            number = int(number_raw) if number_raw is not None else -1
        except Exception:
            number = -1
        order = str(payload.get("order") or "asc").lower()
        if order not in ("asc", "desc"):
            order = "asc"
        logger.info("从db中开始获取聊天记录")
        # 仅进行数据库读取
        conn = get_conn()
        try:
            # 如果提供了 friendId，优先使用；否则根据备注/昵称查找
            cur = conn.cursor()
            used_id = None
            used_name = friend_name
            if friend_id is not None:
                try:
                    cur.execute("SELECT id, nickname, remark FROM friends_info WHERE id = ? LIMIT 1", (int(friend_id),))
                    row = cur.fetchone()
                    if row is not None:
                        used_id = int(row[0]) if row[0] is not None else None
                        nickname = (row[1] or "").strip()
                        remark = (row[2] or "").strip()
                        used_name = nickname or remark or friend_name
                except Exception:
                    # id 查询失败则回退到名称匹配
                    used_id = None
            if used_id is None:
                cur.execute(
                    "SELECT id, nickname, remark FROM friends_info WHERE remark = ? OR nickname = ? LIMIT 1",
                    (friend_name, friend_name),
                )
                row = cur.fetchone()
                if row is not None:
                    used_id = int(row[0]) if row[0] is not None else None
                    nickname = (row[1] or "").strip()
                    remark = (row[2] or "").strip()
                    used_name = nickname or remark or friend_name

            # 读取 chat_history
            order_sql = "DESC" if order == "desc" else "ASC"
            if used_id is not None:
                cur.execute(
                    f"""
                    SELECT sender, content, time_text, time_ms, msg_type
                    FROM chat_history
                    WHERE friend_id = ?
                    ORDER BY COALESCE(time_ms, 0) {order_sql}, id {order_sql}
                    LIMIT ?
                    """,
                    (used_id, number),
                )
            else:
                cur.execute(
                    f"""
                    SELECT sender, content, time_text, time_ms, msg_type
                    FROM chat_history
                    WHERE friend_name = ?
                    ORDER BY COALESCE(time_ms, 0) {order_sql}, id {order_sql}
                    LIMIT ?
                    """,
                    (used_name, number),
                )
            rows = cur.fetchall()

            # 规范化返回给前端的字段
            def _fmt_time(r: sqlite3.Row) -> str:
                t = r["time_text"]
                if t:
                    return str(t)
                ms = r["time_ms"]
                try:
                    ms_int = int(ms) if ms is not None else 0
                except Exception:
                    ms_int = 0
                if ms_int > 0:
                    # 返回 ISO 8601 字符串，便于前端 Date.parse 解析
                    import datetime as _dt
                    return _dt.datetime.utcfromtimestamp(ms_int / 1000).isoformat() + "Z"
                return ""

            history = [
                {
                    "sender": (r["sender"] or ""),
                    "content": (r["content"] or ""),
                    "time": _fmt_time(r),
                    "type": (r["msg_type"] or ""),
                }
                for r in rows
            ]

            return {
                "success": True,
                "history": history,
                "total": len(history),
                "used_nickname": used_name,
                "friend_id": used_id,
            }
        finally:
            conn.close()
    except Exception as e:
        return {"success": False, "error": str(e)}


# 抓取并保存聊天记录的接口：支持好友和群聊
@app.post("/api/fetch-and-save-chat-history")
def api_fetch_and_save_chat_history(payload: Dict[str, Any] = Body(...)) -> Dict[str, Any]:
    """
    请求体：{ name: string, type?: "friend"|"group", number?: int, capture_screen?: bool, folder_path?: string }
    行为：调用封装函数抓取并写入 SQLite 的 chat_history
    返回：{ success: bool, saved?: int, count?: int, type?: string, error?: string }
    """
    try:
        name = str(payload.get("name") or "").strip()
        if not name:
            return {"success": False, "error": "name is required"}
        
        chat_type = str(payload.get("type") or "friend").strip()
        if chat_type not in ("friend", "group"):
            chat_type = "friend"
            
        number = int(payload.get("number") or 100)
        cs_raw = payload.get("capture_screen")
        capture_screen = bool(cs_raw) if cs_raw is not None else False
        folder_path = payload.get("folder_path")

        # 调用 main.py 中的新封装函数
        try:
            from main import fetch_and_save_chat_history  # type: ignore
        except Exception as e:
            return {"success": False, "error": f"import error: {e}"}

        result = fetch_and_save_chat_history(
            name=name,
            chat_type=chat_type,
            number=number,
            capture_screen=capture_screen,
            folder_path=folder_path if isinstance(folder_path, str) else None,
        )
        return {"success": True, **result}
    except Exception as e:
        return {"success": False, "error": str(e)}


# 为了兼容性保留旧的接口
@app.post("/api/fetch-and-save-friend-chat-history")
def api_fetch_and_save_friend_chat_history(payload: Dict[str, Any] = Body(...)) -> Dict[str, Any]:
    """
    请求体：{ nickname?: string, friendName?: string, number?: int, capture_screen?: bool, folder_path?: string }
    行为：调用 封装函数抓取并写入 SQLite 的 chat_history
    返回：{ success: bool, saved?: int, count?: int, error?: string }
    """
    try:
        nickname = str(payload.get("nickname") or payload.get("friendName") or "").strip()
        if not nickname:
            return {"success": False, "error": "nickname (or friendName) is required"}
        number = int(payload.get("number") or 100)
        cs_raw = payload.get("capture_screen")
        capture_screen = bool(cs_raw) if cs_raw is not None else False
        folder_path = payload.get("folder_path")

        # 调用新的通用函数，默认类型为 friend
        try:
            from main import fetch_and_save_chat_history  # type: ignore
        except Exception as e:
            return {"success": False, "error": f"import error: {e}"}

        result = fetch_and_save_chat_history(
            name=nickname,
            chat_type="friend",
            number=number,
            capture_screen=capture_screen,
            folder_path=folder_path if isinstance(folder_path, str) else None,
        )
        # 为了兼容性，移除 type 字段
        return {"success": True, "saved": result.get("saved"), "count": result.get("count")}
    except Exception as e:
        return {"success": False, "error": str(e)}


class TopicItem(BaseModel):
    key: str
    count: int


class OpinionAnalysis(BaseModel):
    total: int
    positive: int
    negative: int
    neutral: int
    sentiment_label: str
    topics: List[TopicItem]
    warnings: List[str]


@app.post("/api/opinion-analysis")
def api_opinion_analysis(payload: Dict[str, Any] = Body(...)) -> Dict[str, Any]:
    try:
        friend_name = str(payload.get("friendName") or "").strip()
        friend_id = payload.get("friendId")
        number_raw = payload.get("number")
        try:
            number = int(number_raw) if number_raw is not None else -1
        except Exception:
            number = -1
        if not friend_name and not friend_id:
            return {"success": False, "error": "friendName or friendId is required"}

        conn = get_conn()
        try:
            cur = conn.cursor()
            used_id = None
            used_name = friend_name
            if friend_id is not None:
                try:
                    cur.execute("SELECT id, nickname, remark FROM friends_info WHERE id = ? LIMIT 1", (int(friend_id),))
                    row = cur.fetchone()
                    if row is not None:
                        used_id = int(row[0]) if row[0] is not None else None
                        nickname = (row[1] or "").strip()
                        remark = (row[2] or "").strip()
                        used_name = nickname or remark or friend_name
                except Exception:
                    used_id = None
            if used_id is None:
                cur.execute(
                    "SELECT id, nickname, remark FROM friends_info WHERE remark = ? OR nickname = ? LIMIT 1",
                    (friend_name, friend_name),
                )
                row = cur.fetchone()
                if row is not None:
                    used_id = int(row[0]) if row[0] is not None else None
                    nickname = (row[1] or "").strip()
                    remark = (row[2] or "").strip()
                    used_name = nickname or remark or friend_name

            order_sql = "DESC"
            if used_id is not None:
                if number is not None and number > 0:
                    cur.execute(
                        f"""
                        SELECT sender, content
                        FROM chat_history
                        WHERE friend_id = ?
                        ORDER BY COALESCE(time_ms, 0) {order_sql}, id {order_sql}
                        LIMIT ?
                        """,
                        (used_id, number),
                    )
                else:
                    cur.execute(
                        f"""
                        SELECT sender, content
                        FROM chat_history
                        WHERE friend_id = ?
                        ORDER BY COALESCE(time_ms, 0) {order_sql}, id {order_sql}
                        """,
                        (used_id,),
                    )
            else:
                if number is not None and number > 0:
                    cur.execute(
                        f"""
                        SELECT sender, content
                        FROM chat_history
                        WHERE friend_name = ?
                        ORDER BY COALESCE(time_ms, 0) {order_sql}, id {order_sql}
                        LIMIT ?
                        """,
                        (used_name, number),
                    )
                else:
                    cur.execute(
                        f"""
                        SELECT sender, content
                        FROM chat_history
                        WHERE friend_name = ?
                        ORDER BY COALESCE(time_ms, 0) {order_sql}, id {order_sql}
                        """,
                        (used_name,),
                    )
            rows = cur.fetchall()
        finally:
            conn.close()

        lines = [f"{(r[0] or '')}: {(r[1] or '')}" for r in rows]
        api_key = os.getenv("DEEPSEEK_API_KEY") or os.getenv("DEEPSEEK_KEY") or ""
        base_url = os.getenv("DEEPSEEK_BASE_URL") or "https://api.deepseek.com/v1"
        if not api_key:
            return {"success": False, "error": "Missing DEEPSEEK_API_KEY"}
        provider = OpenAIProvider(base_url=base_url, api_key=api_key)
        agent = Agent(
            model=OpenAIChatModel("deepseek-chat", provider=provider),
            output_type=OpinionAnalysis,
            system_prompt="你是一名中文舆情分析助手，请根据聊天记录统计正负中性数量、提取主题并给出风险预警，返回结构化结果。",
        )
        import time as _t
        t0 = _t.perf_counter()
        result = agent.run_sync("\n".join(lines))
        t1 = _t.perf_counter()
        out = result.output
        score = 0.0
        try:
            total = max(int(out.total or 0), 1)
            score = (int(out.positive or 0) - int(out.negative or 0)) / total
        except Exception:
            score = 0.0
        return {
            "success": True,
            "total": out.total,
            "positive": out.positive,
            "negative": out.negative,
            "neutral": out.neutral,
            "sentimentLabel": out.sentiment_label,
            "topics": [
                {"key": t.key, "count": t.count} for t in (out.topics or [])
            ],
            "warnings": list(out.warnings or []),
            "analysisMs": int((t1 - t0) * 1000),
            "sentimentScore": round(score, 3),
            "used_nickname": used_name,
            "friend_id": used_id,
        }
    except Exception as e:
        return {"success": False, "error": str(e)}