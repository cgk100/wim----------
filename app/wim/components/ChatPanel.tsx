"use client";
import type { Dispatch, SetStateAction } from "react";

type ChatType = "friend" | "group";
type Message = { id: string; chatType: ChatType; chatName: string; sender: string; content: string; timestamp: number };
type BackendFriend = { id: number; name: string; uid: string; group_id?: number | null; group_name?: string | null };

type Props = {
  filteredBase: Message[];
  paged: Message[];
  selectedChat: string;
  selectedType: "all" | ChatType;
  syncLoading: boolean;
  friendsData: BackendFriend[];
  showSyncModal: boolean;
  setShowSyncModal: Dispatch<SetStateAction<boolean>>;
  syncCount: number;
  setSyncCount: Dispatch<SetStateAction<number>>;
  syncRemote: (num?: number) => Promise<void>;
  page: number;
  setPage: Dispatch<SetStateAction<number>>;
  totalPages: number;
  pageSize: number;
};

export default function ChatPanel(props: Props) {
  const {
    filteredBase,
    paged,
    selectedChat,
    selectedType,
    syncLoading,
    friendsData,
    showSyncModal,
    setShowSyncModal,
    syncCount,
    setSyncCount,
    syncRemote,
    page,
    setPage,
    totalPages,
    pageSize,
  } = props;

  const hasFriendSelected = !!friendsData.find((f) => f.name === selectedChat);

  return (
    <section className="col-span-12 md:col-span-6 flex flex-col h-full min-h-0">
      <div className="mb-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">聊天流（共 {filteredBase.length} 条）</h2>
          <div className="flex items-center gap-2">
            <div className="text-xs text-zinc-500">会话：{selectedChat} · 类型：{selectedType === "all" ? "全部" : selectedType === "friend" ? "好友" : "群聊"}</div>
            <button
              onClick={() => setShowSyncModal(true)}
              disabled={syncLoading}
              className="rounded-full border px-3 py-1.5 text-xs hover:bg-black/5 disabled:opacity-50 dark:border-zinc-700 w-24 whitespace-nowrap"
              title={"抓取并保存该好友的聊天记录"}
            >
              {syncLoading ? "同步中..." : "同步信息"}
            </button>
          </div>
        </div>
      </div>

      {showSyncModal && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/40" onClick={() => setShowSyncModal(false)}>
          <div className="w-full max-w-sm rounded-xl border border-zinc-200 bg-white p-4 shadow-lg dark:border-zinc-800 dark:bg-zinc-900" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 text-sm font-semibold">同步聊天记录</div>
            <div className="mb-3">
              <label className="mb-1 block text-xs text-zinc-500">拉取条数</label>
              <input
                type="number"
                min={1}
                value={syncCount}
                onChange={(e) => {
                  const v = parseInt(e.target.value || "500", 10);
                  setSyncCount(Number.isNaN(v) ? 500 : Math.max(1, v));
                }}
                className="w-full rounded-lg border px-3 py-2 text-sm dark:border-zinc-700"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button className="rounded-lg border px-3 py-1.5 text-sm hover:bg-black/5 dark:border-zinc-700" onClick={() => setShowSyncModal(false)}>取消</button>
              <button
                className="rounded-lg border px-3 py-1.5 text-sm hover:bg-black/5 disabled:opacity-50 dark:border-zinc-700"
                disabled={syncLoading}
                onClick={() => { setShowSyncModal(false); void syncRemote(syncCount); }}
              >获取数据</button>
            </div>
          </div>
        </div>
      )}

      <section className="flex-1 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 flex flex-col">
        <div className="space-y-2 flex-1 overflow-y-auto min-h-0 max-h-[calc(100vh-280px)]">
          {paged.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-zinc-500">暂无聊天数据</div>
          ) : (
            paged.map((m) => {
              const isLeft = m.chatType === "friend" ? m.sender === m.chatName : true;
              const align = isLeft ? "justify-start" : "justify-end";
              const bubbleClass = isLeft ? "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-100" : "bg-emerald-500 text-white";
              const label = isLeft ? m.sender : "我";
              return (
                <div key={m.id} className={`flex ${align}`}>
                  <div className={`max-w-[70%] rounded-2xl px-3 py-2 text-sm shadow-sm ${bubbleClass}`}>
                    <div className="mb-1 text-[11px] opacity-70">{label}</div>
                    <div className="whitespace-pre-wrap break-words leading-6">{m.content}</div>
                    <div className="mt-1 text-right text-[10px] opacity-60">{new Date(m.timestamp).toLocaleString()}</div>
                  </div>
                </div>
              );
            })
          )}
        </div>
        <div className="mt-2 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="rounded-lg border px-2 py-1 hover:bg-black/5 disabled:opacity-50 dark:border-zinc-700"
            >
              上一页
            </button>
            <span>第 {page} / {totalPages} 页</span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="rounded-lg border px-2 py-1 hover:bg-black/5 disabled:opacity-50 dark:border-zinc-700"
            >
              下一页
            </button>
          </div>
          <div className="text-xs text-zinc-500">每页 {pageSize} 条</div>
        </div>
      </section>
    </section>
  );
}