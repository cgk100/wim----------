from pywechat import auto_reply_messages
import pywechat.WechatAuto as wechat
from pywechat.WechatAuto import AutoReply
from pywechat.WechatAuto import Contacts
from pywechat.WechatAuto import FriendSettings
from pywechat.WechatAuto import GroupSettings
import time

import os
import sqlite3
import re
from typing import Any, Dict, List
from datetime import datetime


DB_PATH = os.path.join(os.path.dirname(__file__), "data.db")


def init_db(conn: sqlite3.Connection) -> None:
    cur = conn.cursor()
    # 好友详情表
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS friends_info (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nickname TEXT,
            wechat_id TEXT,
            region TEXT,
            remark TEXT,
            phone TEXT,
            tag TEXT,
            description TEXT,
            privacy TEXT,
            common_groups TEXT,
            signature TEXT,
            source TEXT,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(wechat_id)
        );
        """
    )
    # 群聊信息表
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS groups_info (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            group_name TEXT NOT NULL,
            member_count INTEGER,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(group_name)
        );
        """
    )
    # 聊天记录表（好友）
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS chat_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            friend_id INTEGER,
            friend_name TEXT NOT NULL,
            sender TEXT NOT NULL,
            content TEXT NOT NULL,
            time_text TEXT,
            time_ms INTEGER,
            msg_type TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(friend_name, sender, content, time_text)
        );
        """
    )
    conn.commit()


def _norm_str(v: Any) -> str:
    return "" if v is None else str(v).strip()


def _to_int(v: Any) -> int:
    s = _norm_str(v)
    if s == "":
        return 0
    # 提取数字（如“2个” -> 2）
    m = re.findall(r"\d+", s)
    return int(m[0]) if m else 0


def save_friends_detail(conn: sqlite3.Connection, rows: List[Dict[str, Any]]) -> int:
    """将 Contacts.get_friends_detail() 的结果写入 friends_info 表。

    rows 示例：[{"昵称": "dcy", "微信号": "dcy0508", ...}]
    """
    if not rows:
        return 0
    cur = conn.cursor()
    count = 0
    for r in rows:
        nickname = _norm_str(r.get("昵称"))
        wechat_id = _norm_str(r.get("微信号"))
        region = _norm_str(r.get("地区"))
        remark = _norm_str(r.get("备注"))
        phone = _norm_str(r.get("电话"))
        tag = _norm_str(r.get("标签"))
        description = _norm_str(r.get("描述"))
        privacy = _norm_str(r.get("朋友权限"))
        common_groups = _norm_str(r.get("共同群聊"))
        signature = _norm_str(r.get("个性签名"))
        source = _norm_str(r.get("来源"))

        # 使用 INSERT OR REPLACE 以 wechat_id 作为唯一键进行更新
        cur.execute(
            """
            INSERT OR REPLACE INTO friends_info
            (nickname, wechat_id, region, remark, phone, tag, description, privacy, common_groups, signature, source, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            """,
            (
                nickname,
                wechat_id,
                region,
                remark,
                phone,
                tag,
                description,
                privacy,
                common_groups,
                signature,
                source,
            ),
        )
        count += 1
    conn.commit()
    return count


def save_groups_info(conn: sqlite3.Connection, rows: List[Dict[str, Any]]) -> int:
    """将 Contacts.get_groups_info() 的结果写入 groups_info 表。

    rows 示例：[{"群聊名称": "聊天", "群聊人数": "3"}]
    """
    if not rows:
        return 0
    cur = conn.cursor()
    count = 0
    for r in rows:
        group_name = _norm_str(r.get("群聊名称"))
        member_count = _to_int(r.get("群聊人数"))

        cur.execute(
            """
            INSERT OR REPLACE INTO groups_info
            (group_name, member_count, updated_at)
            VALUES (?, ?, CURRENT_TIMESTAMP)
            """,
            (group_name, member_count),
        )
        count += 1
    conn.commit()
    return count


def _first(d: Dict[str, Any], keys: List[str], default: str = "") -> str:
    for k in keys:
        v = d.get(k)
        if v is not None and str(v).strip() != "":
            return str(v).strip()
    return default


def save_friend_chat_history(conn: sqlite3.Connection, friend_name: str, messages: List[Dict[str, Any]]) -> int:
    """解析并保存好友聊天记录到 chat_history 表。

    messages 每一项中可能包含不同的键名，尽可能兼容：
    - 发送者：sender / 发送者
    - 内容：content / 消息内容 / text
    - 时间：time / 时间 / msg_time
    - 类型：type / 消息类型
    """
    if not messages:
        return 0
    cur = conn.cursor()
    # 尝试匹配 friends_info 中的 friend_id（备注/nickname 匹配）
    cur.execute(
        "SELECT id FROM friends_info WHERE remark = ? OR nickname = ?",
        (friend_name, friend_name),
    )
    row = cur.fetchone()
    friend_id = int(row[0]) if row and row[0] is not None else None

    def parse_time_ms(s: str) -> int | None:
        s = (s or "").strip()
        if not s:
            return None
        for fmt in ("%Y/%m/%d %H:%M:%S", "%Y/%m/%d", "%y/%m/%d %H:%M:%S", "%y/%m/%d"):
            try:
                return int(datetime.strptime(s, fmt).timestamp() * 1000)
            except Exception:
                continue
        # 尝试使用通用解析
        try:
            return int(datetime.fromtimestamp(int(s)).timestamp() * 1000)
        except Exception:
            return None

    inserted = 0
    for m in messages:
        # 兼容返回为数组的情况：[nickname, date, content]
        if isinstance(m, (list, tuple)):
            sender = _norm_str(m[0] if len(m) > 0 else friend_name)
            time_text = _norm_str(m[1] if len(m) > 1 else "")
            content = _norm_str(m[2] if len(m) > 2 else "")
            msg_type = "text"
            time_ms = parse_time_ms(time_text)
        else:
            sender = _first(m, ["sender", "发送者"], friend_name)
            content = _first(m, ["content", "消息内容", "text"], "")
            time_text = _first(m, ["time", "时间", "msg_time"], "")
            msg_type = _first(m, ["type", "消息类型"], "")
            time_ms = None
            try:
                if isinstance(m.get("time_ms"), (int, float)):
                    time_ms = int(m["time_ms"])  # type: ignore[index]
            except Exception:
                time_ms = None

        cur.execute(
            """
            INSERT OR IGNORE INTO chat_history
            (friend_id, friend_name, sender, content, time_text, time_ms, msg_type)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (friend_id, friend_name, sender, content, time_text, time_ms, msg_type),
        )
        inserted += cur.rowcount if hasattr(cur, "rowcount") else 1

    conn.commit()
    return inserted


def fetch_group_chat_history(group_name: str, number: int = 100, capture_screen: bool = True, folder_path: str | None = None) -> List[Dict[str, Any]]:
    """调用 WechatAuto 获取群聊聊天记录并返回 JSON 列表。"""
    kw: Dict[str, Any] = {
        "friend": group_name,
        "number": number,
        "capture_screen": capture_screen,
    }
    if folder_path:
        kw["folder_path"] = folder_path
    data = GroupSettings.get_chat_history(**kw)
    # 归一为 list[dict]
    import json

    parsed = data
    if isinstance(data, str):
        try:
            parsed = json.loads(data)
        except Exception:
            parsed = []
    if isinstance(parsed, dict):
        # 可能形如 {"history": [...]}，取列表
        for k in ("history", "data", "messages"):
            v = parsed.get(k)  # type: ignore[call-arg]
            if isinstance(v, list):
                parsed = v
                break
    if not isinstance(parsed, list):
        return []
    # 转换数组格式为字典格式，统一输出
    def parse_time_ms(s: str) -> int | None:
        s = (s or "").strip()
        if not s:
            return None
        for fmt in ("%Y/%m/%d %H:%M:%S", "%Y/%m/%d", "%y/%m/%d %H:%M:%S", "%y/%m/%d"):
            try:
                return int(datetime.strptime(s, fmt).timestamp() * 1000)
            except Exception:
                continue
        return None

    normalized: List[Dict[str, Any]] = []
    for item in parsed:
        if isinstance(item, dict):
            normalized.append(item)
        elif isinstance(item, (list, tuple)):
            sender = _norm_str(item[0] if len(item) > 0 else group_name)
            time_text = _norm_str(item[1] if len(item) > 1 else "")
            content = _norm_str(item[2] if len(item) > 2 else "")
            normalized.append({
                "sender": sender,
                "content": content,
                "time": time_text,
                "type": "text",
                "time_ms": parse_time_ms(time_text),
            })
    return normalized


def fetch_friend_chat_history(friend_name: str, number: int = 100, capture_screen: bool = True, folder_path: str | None = None) -> List[Dict[str, Any]]:
    """调用 WechatAuto 获取好友聊天记录并返回 JSON 列表。"""
    kw: Dict[str, Any] = {
        "friend": friend_name,
        "number": number,
        "capture_screen": capture_screen,
    }
    if folder_path:
        kw["folder_path"] = folder_path
    data = FriendSettings.get_chat_history(**kw)
    import json
    parsed = data
    if isinstance(data, str):
        try:
            parsed = json.loads(data)
        except Exception:
            parsed = []
    if isinstance(parsed, dict):
        for k in ("history", "data", "messages"):
            v = parsed.get(k)  # type: ignore[call-arg]
            if isinstance(v, list):
                parsed = v
                break
    if not isinstance(parsed, list):
        return []
    def parse_time_ms(s: str) -> int | None:
        s = (s or "").strip()
        if not s:
            return None
        for fmt in ("%Y/%m/%d %H:%M:%S", "%Y/%m/%d", "%y/%m/%d %H:%M:%S", "%y/%m/%d"):
            try:
                return int(datetime.strptime(s, fmt).timestamp() * 1000)
            except Exception:
                continue
        return None
    normalized: List[Dict[str, Any]] = []
    for item in parsed:
        if isinstance(item, dict):
            normalized.append(item)
        elif isinstance(item, (list, tuple)):
            sender = _norm_str(item[0] if len(item) > 0 else friend_name)
            time_text = _norm_str(item[1] if len(item) > 1 else "")
            content = _norm_str(item[2] if len(item) > 2 else "")
            normalized.append({
                "sender": sender,
                "content": content,
                "time": time_text,
                "type": "text",
                "time_ms": parse_time_ms(time_text),
            })
    return normalized


def save_group_chat_history(conn: sqlite3.Connection, group_name: str, messages: List[Dict[str, Any]]) -> int:
    """解析并保存群聊聊天记录到 chat_history 表。

    messages 每一项中可能包含不同的键名，尽可能兼容：
    - 发送者：sender / 发送者
    - 内容：content / 消息内容 / text
    - 时间：time / 时间 / msg_time
    - 类型：type / 消息类型
    """
    if not messages:
        return 0
    cur = conn.cursor()
    
    # 尝试匹配 groups_info 中的群聊ID
    cur.execute(
        "SELECT id FROM groups_info WHERE group_name = ?",
        (group_name,),
    )
    row = cur.fetchone()
    group_id = int(row[0]) if row and row[0] is not None else None
    # 若未找到群聊ID，则尝试插入一条群聊信息后再获取ID，确保 friend_id 不为空
    if group_id is None:
        try:
            cur.execute(
                """
                INSERT OR IGNORE INTO groups_info (group_name, member_count, updated_at)
                VALUES (?, NULL, CURRENT_TIMESTAMP)
                """,
                (group_name,),
            )
            # 再次查询以获取ID
            cur.execute(
                "SELECT id FROM groups_info WHERE group_name = ?",
                (group_name,),
            )
            row = cur.fetchone()
            group_id = int(row[0]) if row and row[0] is not None else None
        except Exception:
            group_id = None

    # 补齐历史数据中的空 friend_id（由于唯一键约束导致的忽略插入）
    if group_id is not None:
        cur.execute(
            "UPDATE chat_history SET friend_id = ? WHERE friend_id IS NULL AND friend_name = ?",
            (group_id, group_name),
        )
    
    def parse_time_ms(s: str) -> int | None:
        s = (s or "").strip()
        if not s:
            return None
        for fmt in ("%Y/%m/%d %H:%M:%S", "%Y/%m/%d", "%y/%m/%d %H:%M:%S", "%y/%m/%d"):
            try:
                return int(datetime.strptime(s, fmt).timestamp() * 1000)
            except Exception:
                continue
        # 尝试使用通用解析
        try:
            return int(datetime.fromtimestamp(int(s)).timestamp() * 1000)
        except Exception:
            return None

    inserted = 0
    for m in messages:
        # 兼容返回为数组的情况：[nickname, date, content]
        if isinstance(m, (list, tuple)):
            sender = _norm_str(m[0] if len(m) > 0 else "")
            time_text = _norm_str(m[1] if len(m) > 1 else "")
            content = _norm_str(m[2] if len(m) > 2 else "")
            msg_type = "text"
            time_ms = parse_time_ms(time_text)
        else:
            sender = _first(m, ["sender", "发送者"], "")
            content = _first(m, ["content", "消息内容", "text"], "")
            time_text = _first(m, ["time", "时间", "msg_time"], "")
            msg_type = _first(m, ["type", "消息类型"], "")
            time_ms = None
            try:
                if isinstance(m.get("time_ms"), (int, float)):
                    time_ms = int(m["time_ms"])  # type: ignore[index]
            except Exception:
                time_ms = None

        cur.execute(
            """
            INSERT OR IGNORE INTO chat_history
            (friend_id, friend_name, sender, content, time_text, time_ms, msg_type)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (group_id, group_name, sender, content, time_text, time_ms, msg_type),
        )
        inserted += cur.rowcount if hasattr(cur, "rowcount") else 1

    conn.commit()
    return inserted


def fetch_and_save_chat_history(name: str, chat_type: str = "friend", number: int = 100, capture_screen: bool = True, folder_path: str | None = None) -> Dict[str, Any]:
    """封装：获取指定好友或群聊的聊天记录并写入 chat_history。

    入参：名称、类型（friend/group）、记录条数、是否截图（可选 folder_path）
    返回：{"saved": 写入条数, "count": 抓取条数, "type": 类型}
    """
    conn = sqlite3.connect(DB_PATH)
    try:
        init_db(conn)
        
        if chat_type == "group":
            # 群聊聊天记录获取
            msgs = fetch_group_chat_history(name, number=number, capture_screen=capture_screen, folder_path=folder_path)
            saved = save_group_chat_history(conn, name, msgs)
        else:
            # 好友聊天记录获取
            msgs = fetch_friend_chat_history(name, number=number, capture_screen=capture_screen, folder_path=folder_path)
            saved = save_friend_chat_history(conn, name, msgs)
            
        return {"saved": saved, "count": len(msgs), "type": chat_type}
    finally:
        conn.close()


def fetch_and_save_friend_chat_history(nickname: str, number: int = 100, capture_screen: bool = True, folder_path: str | None = None) -> Dict[str, Any]:
    """封装：获取指定好友的聊天记录并写入 chat_history。

    入参：好友昵称、记录条数、是否截图（可选 folder_path）
    返回：{"saved": 写入条数, "count": 抓取条数}
    """
    conn = sqlite3.connect(DB_PATH)
    try:
        init_db(conn)
        msgs = fetch_friend_chat_history(nickname, number=number, capture_screen=capture_screen, folder_path=folder_path)
        saved = save_friend_chat_history(conn, nickname, msgs)
        return {"saved": saved, "count": len(msgs)}
    finally:
        conn.close()


def sync_contacts(clear: bool = True) -> Dict[str, Any]:
    friends = Contacts.get_friends_detail()
    time.sleep(3)
    groups = Contacts.get_groups_info()
    conn = sqlite3.connect(DB_PATH)
    try:
        init_db(conn)
        if clear:
            cur = conn.cursor()
            cur.execute("DELETE FROM friends_info")
            cur.execute("DELETE FROM groups_info")
            conn.commit()
        f_cnt = save_friends_detail(conn, friends if isinstance(friends, list) else [])
        g_cnt = save_groups_info(conn, groups if isinstance(groups, list) else [])
        return {"friends": f_cnt, "groups": g_cnt}
    finally:
        conn.close()

def main() -> None:
    fetch_and_save_friend_chat_history(nickname="年瑞-小胖",number=100,capture_screen=False)
if __name__ == "__main__":
    main()