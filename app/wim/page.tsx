"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import LeftPanel from "./components/LeftPanel";
import ChatPanel from "./components/ChatPanel";
import RightPanel from "./components/RightPanel";

type ChatType = "friend" | "group";

type Message = {
  id: string;
  chatType: ChatType;
  chatName: string; // 好友名或群名
  sender: string; // 发送者昵称
  content: string;
  timestamp: number; // ms
};

type Analysis = {
  total: number;
  positive: number;
  negative: number;
  neutral: number;
  sentimentScore: number; // -1 ~ 1
  sentimentLabel: "负面" | "中性" | "正面";
  topics: { key: string; count: number }[];
  warnings: string[];
  analysisMs: number;
};
// 后端好友接口返回的模型（用于类型提示）
type BackendFriend = {
  id: number;
  name: string;
  uid: string;
  local?: string;
  phone?: string;
  created_at?: string;
  updated_at?: string;
  group_id?: number | null;
  group_name?: string | null;
};

const POS_WORDS = [
  "好",
  "赞",
  "满意",
  "喜欢",
  "支持",
  "棒",
  "给力",
  "顺利",
  "开心",
  "实惠",
  "优惠",
  "靠谱",
  "值得",
  "推荐",
];
const NEG_WORDS = [
  "差",
  "不行",
  "失望",
  "吐槽",
  "投诉",
  "生气",
  "贵",
  "迟到",
  "延期",
  "退款",
  "bug",
  "坑",
  "崩了",
  "卡",
  "糟糕",
  "风险",
  "隐私",
  "违法",
  "违规",
];
const TOPIC_MAP: Record<string, string> = {
  活动: "活动",
  退款: "售后",
  投诉: "售后",
  bug: "质量",
  故障: "质量",
  上线: "发布",
  出货: "物流",
  配送: "物流",
  聚餐: "团队",
  招聘: "招聘",
  价格: "价格",
  折扣: "促销",
  优惠: "促销",
  评价: "口碑",
  竞品: "竞争",
  合规: "合规",
  隐私: "合规",
};

function randInt(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function makeSampleMessages(count = 120): Message[] {
  const friends = ["小李", "小王", "阿美", "老周", "小陈"];
  const groups = ["产品讨论群", "用户反馈群", "售后支持群", "研发群"];
  const samples = [
    "这次活动力度不错，优惠给力",
    "价格有点贵，能不能再优惠点",
    "昨天上线有 bug，影响下单",
    "物流有点慢，客户在投诉",
    "售后处理很及时，用户很满意",
    "今晚聚餐安排一下",
    "竞品最近打折，压力不小",
    "退款流程有点慢，能优化吗",
    "隐私合规要注意，别出问题",
    "用户评价不错，口碑在提升",
    "系统卡顿，体验一般",
    "这方案挺靠谱，值得推荐",
    "客服响应不及时，体验差",
    "新版本功能很棒，点赞",
    "配送延迟，影响收货时间",
  ];
  const now = Date.now();
  const list: Message[] = [];
  for (let i = 0; i < count; i++) {
    const isGroup = Math.random() < 0.55;
    const chatName = isGroup
      ? groups[randInt(0, groups.length - 1)]
      : friends[randInt(0, friends.length - 1)];
    const sender = isGroup
      ? ["小李", "小王", "阿美", "老周", "小陈"][randInt(0, 4)]
      : chatName;
    list.push({
      id: `${i}-${Math.random().toString(16).slice(2)}`,
      chatType: isGroup ? "group" : "friend",
      chatName,
      sender,
      content: samples[randInt(0, samples.length - 1)],
      timestamp: now - randInt(0, 1000 * 60 * 60 * 24 * 7), // 近 7 天
    });
  }
  return list.sort((a, b) => a.timestamp - b.timestamp);
}

function simpleSentiment(text: string): -1 | 0 | 1 {
  const t = text.toLowerCase();
  let score = 0;
  for (const w of POS_WORDS) if (t.includes(w)) score += 1;
  for (const w of NEG_WORDS) if (t.includes(w)) score -= 1;
  if (score > 0) return 1;
  if (score < 0) return -1;
  return 0;
}

function extractTopics(text: string): string[] {
  const keys: string[] = [];
  for (const k in TOPIC_MAP) {
    if (text.includes(k)) keys.push(TOPIC_MAP[k]);
  }
  return keys.length ? keys : ["其他"];
}

function fuzzyMatch(q: string, text: string): boolean {
  const qq = q.toLowerCase().trim();
  const tt = text.toLowerCase();
  if (!qq) return true;
  if (tt.includes(qq)) return true;
  let i = 0;
  for (const ch of qq) {
    i = tt.indexOf(ch, i);
    if (i === -1) return false;
    i++;
  }
  return true;
}

export default function WIMPage() {
  const [messages, setMessages] = useState<Message[]>(() => []);
  const [query, setQuery] = useState("");
  const [listQuery, setListQuery] = useState("");
  const [selectedType, setSelectedType] = useState<"all" | ChatType>("all");
  const [selectedChat, setSelectedChat] = useState<string>("全部");
  const [pageSize, setPageSize] = useState<number>(10);
  const [page, setPage] = useState<number>(1);
  const [friendNames, setFriendNames] = useState<string[]>([]);
  const [friendsData, setFriendsData] = useState<BackendFriend[]>([]);
  const [groupNames, setGroupNames] = useState<string[]>([]);
  const [groupsData, setGroupsData] = useState<Array<{ id: number; name: string; member_count?: number }>>([]);
  const [syncLoading, setSyncLoading] = useState<boolean>(false);
  // 当前选中好友对应的真实昵称（用于判断左/右气泡）
  const [peerNickname, setPeerNickname] = useState<string | null>(null);
  const [showSyncModal, setShowSyncModal] = useState<boolean>(false);
  const [syncCount, setSyncCount] = useState<number>(500);
  const [aiAnalysis, setAiAnalysis] = useState<Analysis | null>(null);
  const [aiLoading, setAiLoading] = useState<boolean>(false);

  // 初始化时从后端拉取好友列表
  useEffect(() => {
    let cancelled = false;
    fetch("http://127.0.0.1:8000/friends")
      .then((r) => r.json())
      .then((data: BackendFriend[]) => {
        if (cancelled) return;
        setFriendsData(Array.isArray(data) ? data : []);
        const names = Array.from(
          new Set(
            (data || [])
              .map((f) => f?.name)
              .filter((n): n is string => typeof n === "string" && n.length > 0)
          )
        ).sort();
        setFriendNames(names);
      })
      .catch((err) => {
        console.warn("获取好友列表失败，继续使用示例会话", err);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 初始化时从后端拉取群聊列表（来自 SQLite）
  useEffect(() => {
    let cancelled = false;
    fetch("http://127.0.0.1:8000/groups")
      .then((r) => r.json())
      .then((data: Array<{ id: number; name: string; member_count?: number }>) => {
        if (cancelled) return;
        const arr = Array.isArray(data) ? data : [];
        setGroupsData(arr);
        const names = Array.from(
          new Set(arr.map((g) => g?.name).filter((n): n is string => typeof n === "string" && n.length > 0))
        ).sort();
        setGroupNames(names);
      })
      .catch((err) => {
        console.warn("获取群聊列表失败，继续使用示例会话", err);
      });
    return () => {
        cancelled = true;
    };
  }, []);

  const chatNames = useMemo(() => {
    if (selectedType === "friend") {
      return ["全部", ...friendNames];
    }
    if (selectedType === "group") {
      return ["全部", ...groupNames];
    }
    // all：合并好友与群聊名称；若均为空，返回仅“全部”
    const names = new Set<string>();
    friendNames.forEach((n) => names.add(n));
    groupNames.forEach((n) => names.add(n));
    return ["全部", ...Array.from(names).sort()];
  }, [selectedType, friendNames, groupNames]);

  const filteredChatNames = useMemo(() => {
    if (!listQuery.trim()) return chatNames;
    return chatNames.filter((n) => fuzzyMatch(listQuery, n));
  }, [chatNames, listQuery]);

  const filteredBase = useMemo(() => {
    let list = messages;
    if (selectedType !== "all") list = list.filter((m) => m.chatType === selectedType);
    if (selectedChat !== "全部") list = list.filter((m) => m.chatName === selectedChat);
    if (query.trim()) list = list.filter((m) => m.content.includes(query.trim()));
    return [...list].sort((a, b) => b.timestamp - a.timestamp);
  }, [messages, selectedType, selectedChat, query]);

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(filteredBase.length / pageSize)),
    [filteredBase.length, pageSize]
  );

  const paged = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredBase.slice(start, start + pageSize);
  }, [filteredBase, page, pageSize]);

  useEffect(() => {
    // 过滤条件变化时，重置到第一页
    setPage(1);
  }, [selectedType, selectedChat, query]);

  useEffect(() => {
    // 保证当前页不越界
    const tp = Math.max(1, Math.ceil(filteredBase.length / pageSize));
    if (page > tp) setPage(tp);
  }, [filteredBase.length, pageSize, page]);

  useEffect(() => {
    const shouldLoad = selectedType !== "all" && selectedChat && selectedChat !== "全部";
    if (!shouldLoad) return;
    void syncData();
  }, [selectedType, selectedChat, friendsData]);

  const syncData = async () => {
    try {
      setSyncLoading(true);
      const isFriend = selectedType === "friend";
      const friend = friendsData.find((f) => f.name === selectedChat);
      const payload = isFriend && friend ? { friendId: friend.id, friendName: friend.name, loadMore: false } : { friendName: selectedChat, loadMore: false };
      const res = await fetch("http://127.0.0.1:8000/api/get-chat-history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!data || data.success !== true) {
        return;
      }
      const history: Array<{ sender?: string; content?: string; time?: string; type?: string }> = data.history || [];
      const parseMs = (t?: string): number => {
        if (!t) return Date.now();
        const ms = Date.parse(t);
        return Number.isNaN(ms) ? Date.now() : ms;
      };
      const chatTypeForMsgs: ChatType = isFriend ? "friend" : "group";
      const chatNameForMsgs = isFriend && friend ? friend.name : selectedChat;
      const senderFallback = chatNameForMsgs;
      const idPrefix = isFriend && friend ? String(friend.id) : String(chatNameForMsgs);
      const newMsgs: Message[] = history.map((h, idx) => ({
        id: `${idPrefix}-${idx}-${Math.random().toString(36).slice(2)}`,
        chatType: chatTypeForMsgs,
        chatName: chatNameForMsgs,
        sender: h.sender || senderFallback,
        content: h.content || "",
        timestamp: parseMs(h.time),
      }));
      setMessages((prev) => {
        const others = prev.filter((m) => !(m.chatType === chatTypeForMsgs && m.chatName === chatNameForMsgs));
        const merged = [...others, ...newMsgs].sort((a, b) => b.timestamp - a.timestamp);
        return merged;
      });
      setPage(1);
    } catch (e) {
    } finally {
      setSyncLoading(false);
    }
  };

  const analysis: Analysis = useMemo(() => {
    const t0 = performance.now();
    let pos = 0,
      neg = 0,
      neu = 0;
    const topicCounter = new Map<string, number>();
    for (const m of filteredBase) {
      const s = simpleSentiment(m.content);
      if (s > 0) pos++;
      else if (s < 0) neg++;
      else neu++;
      for (const k of extractTopics(m.content)) {
        topicCounter.set(k, (topicCounter.get(k) || 0) + 1);
      }
    }
    const total = filteredBase.length || 1;
    const score = (pos - neg) / total;
    const label = score > 0.2 ? "正面" : score < -0.2 ? "负面" : "中性";
    const topics = Array.from(topicCounter.entries())
      .map(([key, count]) => ({ key, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
    const warnings: string[] = [];
    const negRatio = neg / total;
    if (negRatio > 0.3) warnings.push("负面占比偏高，需关注舆情");
    if (topicCounter.get("售后")) warnings.push("售后相关讨论增多，注意退款/投诉");
    if (topicCounter.get("质量")) warnings.push("质量/bug 话题上升，检查版本稳定性");
    if (topicCounter.get("合规")) warnings.push("隐私/合规被提及，评估合规风险");
    const t1 = performance.now();
    return {
      total: total,
      positive: pos,
      negative: neg,
      neutral: neu,
      sentimentScore: Number(score.toFixed(3)),
      sentimentLabel: label,
      topics,
      warnings,
      analysisMs: Number((t1 - t0).toFixed(2)),
    };
  }, [filteredBase]);

  // 计算方式模块已移除


  const clearMessages = () => setMessages([]);

  const syncContacts = async () => {
    try {
      setSyncLoading(true);
      const res = await fetch("http://127.0.0.1:8000/api/sync-contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clear: true }),
      });
      await res.json();
      {
        const r = await fetch("http://127.0.0.1:8000/friends");
        const data: BackendFriend[] = await r.json();
        setFriendsData(Array.isArray(data) ? data : []);
        const names = Array.from(
          new Set(
            (data || [])
              .map((f) => f?.name)
              .filter((n): n is string => typeof n === "string" && n.length > 0)
          )
        ).sort();
        setFriendNames(names);
      }
      {
        const rg = await fetch("http://127.0.0.1:8000/groups");
        const gd: Array<{ id: number; name: string; member_count?: number }> = await rg.json();
        const arr = Array.isArray(gd) ? gd : [];
        setGroupsData(arr);
        const names = Array.from(
          new Set(arr.map((g) => g?.name).filter((n): n is string => typeof n === "string" && n.length > 0))
        ).sort();
        setGroupNames(names);
      }
    } catch (e) {
    } finally {
      setSyncLoading(false);
    }
  };

  const syncRemote = async (num?: number) => {
    try {
      setSyncLoading(true);
      const useNum = typeof num === "number" && num > 0 ? num : 500;
      // 根据选择的类型决定是好友还是群聊
      const chatType = selectedType === "group" ? "group" : "friend";
      
      const res = await fetch("http://127.0.0.1:8000/api/fetch-and-save-chat-history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: selectedChat, type: chatType, number: useNum, capture_screen: false }),
      });
      const data = await res.json();
      if (!data || data.success !== true) {
        console.warn("同步信息接口调用失败", data);
        return;
      }
      await syncData();
    } catch (e) {
      console.warn("调用同步信息接口异常", e);
    } finally {
      setSyncLoading(false);
    }
  };

  const aiAnalyzeRemote = async () => {
    try {
      if (!selectedChat || selectedChat === "全部") return;
      const isFriend = selectedType === "friend";
      const friend = friendsData.find((f) => f.name === selectedChat);
      setAiLoading(true);
      const payload = isFriend && friend
        ? { friendId: friend.id, friendName: friend.name, number: 0 }
        : { friendName: selectedChat, number: 0 };
      const res = await fetch("http://127.0.0.1:8000/api/opinion-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!data || data.success !== true) {
        setAiAnalysis(null);
        return;
      }
      const total = Number(data.total || 0);
      const positive = Number(data.positive || 0);
      const negative = Number(data.negative || 0);
      const neutral = Number(data.neutral || 0);
      const scoreRaw = typeof data.sentimentScore === "number" ? data.sentimentScore : (positive - negative) / Math.max(total || 1, 1);
      const topicsRaw: Array<{ key?: unknown; count?: unknown }> = Array.isArray(data.topics) ? (data.topics as Array<{ key?: unknown; count?: unknown }>) : [];
      const warningsRaw: Array<unknown> = Array.isArray(data.warnings) ? (data.warnings as Array<unknown>) : [];
      const a: Analysis = {
        total,
        positive,
        negative,
        neutral,
        sentimentScore: Number(Number(scoreRaw).toFixed(3)),
        sentimentLabel: typeof data.sentimentLabel === "string" && data.sentimentLabel ? data.sentimentLabel : "中性",
        topics: topicsRaw.map((t) => ({ key: String(t.key ?? ""), count: Number(t.count ?? 0) })),
        warnings: warningsRaw.map((w) => String(w)),
        analysisMs: Number(data.analysisMs || 0),
      };
      setAiAnalysis(a);
    } catch (e) {
      setAiAnalysis(null);
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="h-screen bg-zinc-50 text-zinc-900 dark:bg-black dark:text-zinc-100 flex flex-col">
      {/* 顶部导航 */}
      <header className="sticky top-0 z-10 h-14 border-b border-zinc-200 bg-white/80 backdrop-blur dark:border-zinc-800 dark:bg-black/70">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded bg-zinc-900 text-white dark:bg-zinc-100 dark:text-black">W</span>
            <div>
              <h1 className="text-lg font-semibold">WIM · WeChat Insight Monitor</h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">监控微信好友/群聊并进行 AI 舆情分析</p>
            </div>
          </div>
          <nav className="flex items-center gap-3 text-sm">
          </nav>
        </div>
      </header>

      {/* 主体布局 */}
      <main className="mx-auto grid h-[calc(100vh-56px)] max-w-7xl grid-cols-12 gap-4 px-6 py-6 overflow-hidden">
        <LeftPanel
          selectedType={selectedType}
          setSelectedType={setSelectedType}
          listQuery={listQuery}
          setListQuery={setListQuery}
          filteredChatNames={filteredChatNames}
          selectedChat={selectedChat}
          setSelectedChat={setSelectedChat}
          friendsData={friendsData}
          messages={messages}
          syncData={syncContacts}
          syncLoading={syncLoading}
        />

        <ChatPanel
          filteredBase={filteredBase}
          paged={paged}
          selectedChat={selectedChat}
          selectedType={selectedType}
          syncLoading={syncLoading}
          friendsData={friendsData}
          showSyncModal={showSyncModal}
          setShowSyncModal={setShowSyncModal}
          syncCount={syncCount}
          setSyncCount={setSyncCount}
          syncRemote={syncRemote}
          page={page}
          setPage={setPage}
          totalPages={totalPages}
          pageSize={pageSize}
        />

        <RightPanel
          aiAnalysis={aiAnalysis}
          aiLoading={aiLoading}
          selectedType={selectedType}
          selectedChat={selectedChat}
          friendsData={friendsData}
          filteredBase={filteredBase}
          aiAnalyzeRemote={aiAnalyzeRemote}
        />
      </main>
    </div>
  );
}
