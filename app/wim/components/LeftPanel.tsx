"use client";
import type { Dispatch, SetStateAction } from "react";

type ChatType = "friend" | "group";
type Message = { id: string; chatType: ChatType; chatName: string; sender: string; content: string; timestamp: number };
type BackendFriend = { id: number; name: string; uid: string; group_id?: number | null; group_name?: string | null };

type Props = {
  selectedType: "all" | ChatType;
  setSelectedType: Dispatch<SetStateAction<"all" | ChatType>>;
  listQuery: string;
  setListQuery: Dispatch<SetStateAction<string>>;
  filteredChatNames: string[];
  selectedChat: string;
  setSelectedChat: Dispatch<SetStateAction<string>>;
  friendsData: BackendFriend[];
  messages: Message[];
  syncData: () => Promise<void>;
  syncLoading: boolean;
};

export default function LeftPanel(props: Props) {
  const {
    selectedType,
    setSelectedType,
    listQuery,
    setListQuery,
    filteredChatNames,
    selectedChat,
    setSelectedChat,
    friendsData,
    messages,
    syncData,
    syncLoading,
  } = props;

  const countFor = (name: string) => messages.filter((m) => (name === "全部" ? true : m.chatName === name)).length;
  const hasFriendSelected = !!friendsData.find((f) => f.name === selectedChat);

  return (
    <aside className="col-span-12 md:col-span-3 h-full min-h-0 flex flex-col">
      <section className="mb-4 h-full rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 flex flex-col">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">我的好友</h2>
          <button
            onClick={syncData}
            disabled={syncLoading}
            className="rounded-full border px-3 py-1.5 text-xs hover:bg-black/5 disabled:opacity-50 dark:border-zinc-700 w-24 whitespace-nowrap"
            title={"从后端同步该好友的聊天记录"}
          >
            {syncLoading ? "同步中..." : "同步好友"}
          </button>
        </div>
        <div className="mb-3 flex gap-2">
          {(["all", "friend", "group"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setSelectedType(t)}
              className={
                "rounded-full border px-3 py-1 text-sm " +
                (selectedType === t
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-black"
                  : "hover:bg-black/5 dark:border-zinc-700")
              }
            >
              {t === "all" ? "全部" : t === "friend" ? "好友" : "群聊"}
            </button>
          ))}
        </div>

        <div className="mb-3">
          <input
            value={listQuery}
            onChange={(e) => setListQuery(e.target.value)}
            type="text"
            placeholder="搜索好友/群聊"
            className="w-full rounded-lg border px-3 py-2 text-sm dark:border-zinc-700"
          />
        </div>

        <div className="flex-1 overflow-y-scroll rounded-lg border border-zinc-200 dark:border-zinc-700 min-h-0 max-h-[calc(100vh-200px)]">
          {filteredChatNames.map((name) => (
            <button
              key={name}
              onClick={() => setSelectedChat(name)}
              className={
                "flex w-full items-center justify-between px-3 py-2 text-sm " +
                (selectedChat === name ? "bg-zinc-100 dark:bg-zinc-800" : "hover:bg-black/5")
              }
            >
              <span>{name}</span>
            </button>
          ))}
        </div>
      </section>
    </aside>
  );
}