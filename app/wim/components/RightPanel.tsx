"use client";

type Analysis = {
  total: number;
  positive: number;
  negative: number;
  neutral: number;
  sentimentScore: number;
  sentimentLabel: "负面" | "中性" | "正面";
  topics: { key: string; count: number }[];
  warnings: string[];
  analysisMs: number;
};
type ChatType = "friend" | "group";
type BackendFriend = { id: number; name: string; uid: string; group_id?: number | null; group_name?: string | null };
type Message = { id: string; chatType: ChatType; chatName: string; sender: string; content: string; timestamp: number };

type Props = {
  aiAnalysis: Analysis | null;
  aiLoading: boolean;
  selectedType: "all" | ChatType;
  selectedChat: string;
  friendsData: BackendFriend[];
  filteredBase: Message[];
  aiAnalyzeRemote: () => Promise<void>;
};

export default function RightPanel(props: Props) {
  const { aiAnalysis, aiLoading, selectedType, selectedChat, friendsData, filteredBase, aiAnalyzeRemote } = props;
  const hasFriendSelected = !!friendsData.find((f) => f.name === selectedChat);
  const POS_WORDS = ["好","赞","满意","喜欢","支持","棒","给力","顺利","开心","实惠","优惠","靠谱","值得","推荐"];
  const NEG_WORDS = ["差","不行","失望","吐槽","投诉","生气","贵","迟到","延期","退款","bug","坑","崩了","卡","糟糕","风险","隐私","违法","违规","故障"];
  const TOPIC_MAP: Record<string,string> = {活动:"活动",退款:"售后",投诉:"售后",bug:"质量",故障:"质量",上线:"发布",出货:"物流",配送:"物流",聚餐:"团队",招聘:"招聘",价格:"价格",折扣:"促销",优惠:"促销",评价:"口碑",竞品:"竞争",合规:"合规",隐私:"合规"};
  const simpleSentiment = (t:string) => {
    const s = t.toLowerCase();
    let p = 0, n = 0;
    for (const w of POS_WORDS) if (s.includes(w)) p++;
    for (const w of NEG_WORDS) if (s.includes(w)) n++;
    if (p > n) return 1;
    if (n > p) return -1;
    return 0;
  };
  const extractTopics = (t:string) => {
    const keys: string[] = [];
    for (const k in TOPIC_MAP) if (t.includes(k)) keys.push(TOPIC_MAP[k]);
    return keys;
  };
  const trendMap = new Map<string,{pos:number;neg:number;neu:number}>();
  for (const m of filteredBase) {
    const d = new Date(m.timestamp).toISOString().slice(0,10);
    const s = simpleSentiment(m.content);
    const cur = trendMap.get(d) || {pos:0,neg:0,neu:0};
    if (s > 0) cur.pos++; else if (s < 0) cur.neg++; else cur.neu++;
    trendMap.set(d, cur);
  }
  const trend = Array.from(trendMap.entries()).sort((a,b) => a[0].localeCompare(b[0]));
  const topicMatrix = new Map<string,{pos:number;neg:number;neu:number}>();
  for (const m of filteredBase) {
    const s = simpleSentiment(m.content);
    const ts = extractTopics(m.content);
    for (const t of ts) {
      const v = topicMatrix.get(t) || {pos:0,neg:0,neu:0};
      if (s > 0) v.pos++; else if (s < 0) v.neg++; else v.neu++;
      topicMatrix.set(t, v);
    }
  }
  const topicsArr = Array.from(topicMatrix.entries()).map(([key,val]) => ({key, ...val})).sort((a,b)=> (b.pos+b.neg+b.neu) - (a.pos+a.neg+a.neu)).slice(0,8);
  let negCount = 0, totalCount = 0;
  for (const [,v] of trendMap) { negCount += v.neg; totalCount += v.pos + v.neg + v.neu; }
  const negRatio = totalCount ? negCount / totalCount : 0;
  let sensitiveWeight = 0;
  for (const [k,v] of topicMatrix) if (["合规","隐私","售后","质量"].includes(k)) sensitiveWeight += v.pos + v.neg + v.neu;
  const riskScore = Math.min(100, Math.round(negRatio*70 + Math.min(30, sensitiveWeight)));
  const latest = trend.length ? trend[trend.length-1][1] : {pos:0,neg:0,neu:0};
  const prevRange = trend.slice(0, -1);
  let prevNegRatio = 0, prevTotal = 0, prevNeg = 0;
  for (const [,v] of prevRange) { prevNeg += v.neg; prevTotal += v.pos + v.neg + v.neu; }
  prevNegRatio = prevTotal ? prevNeg / prevTotal : 0;
  const anomaly = (latest.neg + latest.pos + latest.neu) && (latest.neg/(latest.neg+latest.pos+latest.neu) - prevNegRatio > 0.2);

  return (
    <aside className="col-span-12 md:col-span-3 h-full min-h-0 flex flex-col">
      {aiLoading ? (
        <section className="mb-4 flex-1 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 flex flex-col">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold">AI 舆情分析</h2>
            <button
              onClick={() => { void aiAnalyzeRemote(); }}
              disabled={true}
              className="rounded-full border px-3 py-1.5 text-xs opacity-60 dark:border-zinc-700 w-20 whitespace-nowrap"
            >Ai分析</button>
          </div>
          <div className="flex-1 flex items-center gap-2 border-t border-zinc-200 pt-2 text-sm dark:border-zinc-800 min-h-0">
            <span className="inline-block h-4 w-4 animate-spin rounded-full border border-zinc-400 border-t-transparent" />
            <span>AI分析中...</span>
          </div>
        </section>
      ) : aiAnalysis ? (
        <>
          <section className="mb-4 flex-1 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 flex flex-col">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold">AI 舆情分析</h2>
              <button
                onClick={() => { void aiAnalyzeRemote(); }}
                disabled={aiLoading || selectedChat === "全部"}
                className="rounded-full border px-3 py-1.5 text-xs hover:bg-black/5 disabled:opacity-50 dark:border-zinc-700 w-20 whitespace-nowrap"
              >Ai分析</button>
            </div>
            <div className="text-sm border-t border-zinc-200 pt-2 dark:border-zinc-800 flex-1 min-h-0 overflow-y-scroll">
              <div className="mb-2 flex items-center justify-between">
                <span>综合情绪</span>
                <span className="text-xs text-zinc-500">{aiAnalysis.sentimentLabel} · {aiAnalysis.sentimentScore}</span>
              </div>
              <div className="mb-2 text-xs text-zinc-500">情绪趋势</div>
              <div className="mb-3 space-y-1">
                {trend.length === 0 ? (
                  <span className="text-xs text-zinc-500">暂无数据</span>
                ) : (
                  trend.map(([d,v]) => (
                    <div key={d} className="flex items-center gap-2 text-xs">
                      <span className="w-16 text-zinc-500">{d}</span>
                      <div className="flex-1 h-2 rounded bg-zinc-100 dark:bg-zinc-800">
                        <div className="h-2 rounded bg-emerald-500" style={{ width: `${Math.round(((v.pos)/(v.pos+v.neg+v.neu || 1))*100)}%` }} />
                      </div>
                      <div className="flex-1 h-2 rounded bg-zinc-100 dark:bg-zinc-800">
                        <div className="h-2 rounded bg-rose-500" style={{ width: `${Math.round(((v.neg)/(v.pos+v.neg+v.neu || 1))*100)}%` }} />
                      </div>
                      <div className="flex-1 h-2 rounded bg-zinc-100 dark:bg-zinc-800">
                        <div className="h-2 rounded bg-zinc-400" style={{ width: `${Math.round(((v.neu)/(v.pos+v.neg+v.neu || 1))*100)}%` }} />
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="mb-2 text-xs text-zinc-500">主题×情绪</div>
              <div className="mb-3 space-y-2">
                {topicsArr.length === 0 ? (
                  <span className="text-xs text-zinc-500">暂无主题</span>
                ) : (
                  topicsArr.map((t) => (
                    <div key={t.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span>{t.key}</span>
                        <span className="text-zinc-500">{t.pos + t.neg + t.neu}</span>
                      </div>
                      <div className="flex items-center gap-2 text-[10px]">
                        <div className="flex-1 h-2 rounded bg-emerald-100">
                          <div className="h-2 rounded bg-emerald-500" style={{ width: `${Math.round(((t.pos)/Math.max(t.pos+t.neg+t.neu,1))*100)}%` }} />
                        </div>
                        <div className="flex-1 h-2 rounded bg-rose-100">
                          <div className="h-2 rounded bg-rose-500" style={{ width: `${Math.round(((t.neg)/Math.max(t.pos+t.neg+t.neu,1))*100)}%` }} />
                        </div>
                        <div className="flex-1 h-2 rounded bg-zinc-100 dark:bg-zinc-800">
                          <div className="h-2 rounded bg-zinc-400" style={{ width: `${Math.round(((t.neu)/Math.max(t.pos+t.neg+t.neu,1))*100)}%` }} />
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="mb-2 text-xs text-zinc-500">风险指数</div>
              <div className="mb-3 flex items-center justify-between text-xs">
                <div className="w-full h-2 rounded bg-zinc-100 dark:bg-zinc-800">
                  <div className="h-2 rounded bg-amber-500" style={{ width: `${riskScore}%` }} />
                </div>
                <span className="ml-2">{riskScore}</span>
              </div>
              <div className="mb-3 space-y-1">
                <div className="flex items-center gap-2 text-xs">
                  <span className="w-14 text-right text-zinc-500">正面</span>
                  <div className="h-2 w-full rounded bg-emerald-100">
                    <div className="h-2 rounded bg-emerald-500" style={{ width: `${Math.round((aiAnalysis.positive / Math.max(aiAnalysis.total || 1, 1)) * 100)}%` }} />
                  </div>
                  <span className="w-10 text-right">{aiAnalysis.positive}</span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="w-14 text-right text-zinc-500">负面</span>
                  <div className="h-2 w-full rounded bg-rose-100">
                    <div className="h-2 rounded bg-rose-500" style={{ width: `${Math.round((aiAnalysis.negative / Math.max(aiAnalysis.total || 1, 1)) * 100)}%` }} />
                  </div>
                  <span className="w-10 text-right">{aiAnalysis.negative}</span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="w-14 text-right text-zinc-500">中性</span>
                  <div className="h-2 w-full rounded bg-zinc-100 dark:bg-zinc-800">
                    <div className="h-2 rounded bg-zinc-400" style={{ width: `${Math.round((aiAnalysis.neutral / Math.max(aiAnalysis.total || 1, 1)) * 100)}%` }} />
                  </div>
                  <span className="w-10 text-right">{aiAnalysis.neutral}</span>
                </div>
              </div>

              <div className="mb-2 text-xs text-zinc-500">主题</div>
              <div className="flex flex-wrap gap-2">
                {aiAnalysis.topics.length === 0 ? (
                  <span className="text-xs text-zinc-500">暂无主题</span>
                ) : (
                  aiAnalysis.topics.map((t) => (
                    <span key={t.key} className="inline-flex items-center gap-2 rounded-full border px-2 py-1 text-xs dark:border-zinc-700">
                      <span>{t.key}</span>
                      <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] dark:bg-zinc-800">{t.count}</span>
                    </span>
                  ))
                )}
              </div>

              <div className="mb-2 text-xs text-zinc-500">风险预警</div>
              <ul className="space-y-1">
                {aiAnalysis.warnings.length === 0 && !anomaly ? (
                  <li className="text-xs text-zinc-500">暂无明显风险</li>
                ) : (
                  <>
                    {aiAnalysis.warnings.map((w, i) => (
                      <li key={i} className="text-xs text-amber-700">• {w}</li>
                    ))}
                    {anomaly ? (<li className="text-xs text-amber-700">• 负面占比较近期显著上升</li>) : null}
                  </>
                )}
              </ul>

              <div className="mt-3 text-xs text-zinc-500">分析耗时：{aiAnalysis.analysisMs} ms</div>
            </div>
          </section>
        </>
      ) : (
        <section className="flex-1 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 flex flex-col">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold">AI 舆情分析</h2>
            <button
              onClick={() => { void aiAnalyzeRemote(); }}
              disabled={aiLoading || selectedChat === "全部"}
              className="rounded-full border px-3 py-1.5 text-xs hover:bg-black/5 disabled:opacity-50 dark:border-zinc-700 w-20 whitespace-nowrap"
            >Ai分析</button>
          </div>
          <div className="flex-1 flex items-center justify-center border-t border-zinc-200 pt-2 text-xs text-zinc-500 dark:border-zinc-800 min-h-0">暂无分析结果，点击右上方进行分析</div>
        </section>
      )}
    </aside>
  );
}