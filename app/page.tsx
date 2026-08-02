"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { supabase } from "@/lib/supabase";

interface Message {
  id: number;
  content: string;
  created_at: string;
}

/** 便签四种浅底色轮换：便签黄、草绿、湖蓝、金色 */
const NOTE_COLORS = [
  { bg: "bg-[#FFF3B0]", tape: "bg-[#E8D24A]/60" },
  { bg: "bg-[#D8F3DC]", tape: "bg-[#95D5B2]/60" },
  { bg: "bg-[#CDE7F5]", tape: "bg-[#7FC4E8]/60" },
  { bg: "bg-[#FFE8A3]", tape: "bg-[#F0C75E]/60" },
];

/** 由 id 派生的稳定伪随机倾斜角度（-2.5 ~ 2.5 度），不会因重渲染跳动 */
function tiltOf(id: number): number {
  return ((id * 37) % 11) / 2 - 2.5;
}

function relativeTime(iso: string, now: number): string {
  const then = new Date(iso).getTime();
  const diff = Math.max(0, now - then);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  return new Date(iso).toLocaleDateString("zh-CN");
}

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const inputRef = useRef<HTMLTextAreaElement>(null);

  /** 插入一条新留言到列表顶部（按 id 去重，避免与实时推送重复） */
  const prependMessage = useCallback((msg: Message) => {
    setMessages((prev) =>
      prev.some((m) => m.id === msg.id) ? prev : [msg, ...prev],
    );
  }, []);

  const fetchMessages = useCallback(async () => {
    const { data, error: fetchError } = await supabase
      .from("messages")
      .select("id, content, created_at")
      .order("created_at", { ascending: false });
    if (fetchError) {
      setError("留言没能取下来，请稍后再试。");
    } else {
      setError(null);
      setMessages(data ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchMessages();

    // 订阅 messages 表的新增，别人的留言会实时"贴"上来
    const channel = supabase
      .channel("lpt-wall-messages")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        (payload) => prependMessage(payload.new as Message),
      )
      .subscribe();

    // 每 30 秒刷新一次相对时间显示
    const timer = setInterval(() => setNow(Date.now()), 30000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(timer);
    };
  }, [fetchMessages, prependMessage]);

  const canSubmit = draft.trim().length > 0 && !sending;

  async function handleSubmit() {
    const content = draft.trim();
    if (!content || sending) return;
    setSending(true);
    const { data, error: insertError } = await supabase
      .from("messages")
      .insert({ content })
      .select("id, content, created_at")
      .single();
    setSending(false);
    if (insertError) {
      setError("这张便签没贴上去，请再试一次。");
      return;
    }
    setError(null);
    setDraft("");
    if (data) prependMessage(data);
    inputRef.current?.focus();
  }

  return (
    <main className="min-h-screen bg-[#F5EFE6] px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-4xl">
        {/* 标题区 */}
        <header className="mb-10 text-center">
          <h1 className="text-3xl font-bold tracking-wide text-stone-800 sm:text-4xl">
            LPT 匿名留言墙
          </h1>
          <p className="mt-3 text-sm text-stone-500 sm:text-base">
            不用真名，随便写——对新学期的期待、想对自己说的话、想对战友说的话
          </p>
        </header>

        {/* 输入区：一张待填写的空白便签 */}
        <section
          aria-label="写留言"
          className="relative mx-auto mb-12 w-full max-w-md -rotate-1 rounded-sm bg-[#FFFDF5] p-5 pt-7 shadow-[0_4px_12px_rgba(0,0,0,0.12)] transition-transform duration-200 focus-within:rotate-0 focus-within:shadow-[0_8px_20px_rgba(0,0,0,0.16)]"
        >
          {/* 顶部胶带 */}
          <div className="absolute left-1/2 top-0 h-5 w-24 -translate-x-1/2 -translate-y-1/2 rotate-2 bg-white/50 shadow-sm" />
          <div className="relative">
            <textarea
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              rows={4}
              maxLength={500}
              placeholder="写点什么，贴到墙上……"
              className="w-full resize-none bg-transparent text-base leading-relaxed text-stone-800 placeholder:text-stone-400 focus:outline-none"
            />
            <div className="mt-3 flex items-center justify-between">
              <span className="text-xs text-stone-400">匿名发布</span>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={!canSubmit}
                className="rounded-full bg-stone-800 px-5 py-2 text-sm font-medium text-[#FFFDF5] shadow transition-all hover:bg-stone-700 active:scale-95 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-400 disabled:shadow-none"
              >
                {sending ? "贴上去中…" : "贴上墙"}
              </button>
            </div>
          </div>
        </section>

        {/* 错误提示 */}
        {error && (
          <p className="mb-6 text-center text-sm text-red-600">{error}</p>
        )}

        {/* 留言墙 */}
        {loading ? (
          <p className="py-16 text-center text-stone-400">
            正在把墙上的便签取下来……
          </p>
        ) : messages.length === 0 ? (
          <p className="py-16 text-center text-stone-400">
            墙上还是空的，来贴第一张吧。
          </p>
        ) : (
          <section
            aria-label="留言列表"
            className="columns-1 gap-5 sm:columns-2 lg:columns-3"
          >
            {messages.map((msg, index) => {
              const color = NOTE_COLORS[index % NOTE_COLORS.length];
              return (
                <article
                  key={msg.id}
                  style={{ "--tilt": `${tiltOf(msg.id)}deg` } as CSSProperties}
                  className={`relative mb-5 break-inside-avoid rotate-[var(--tilt)] note-in rounded-sm ${color.bg} p-5 pt-7 shadow-[0_3px_10px_rgba(0,0,0,0.1)] transition-transform duration-200 hover:rotate-0 hover:scale-[1.02] hover:shadow-[0_8px_18px_rgba(0,0,0,0.15)]`}
                >
                  {/* 顶部胶带 */}
                  <div
                    className={`absolute left-1/2 top-0 h-5 w-20 -translate-x-1/2 -translate-y-1/2 rotate-1 ${color.tape} shadow-sm`}
                  />
                  <p className="whitespace-pre-wrap break-words text-base leading-relaxed text-stone-800">
                    {msg.content}
                  </p>
                  <time className="mt-4 block text-right text-xs text-stone-500">
                    {relativeTime(msg.created_at, now)}
                  </time>
                </article>
              );
            })}
          </section>
        )}
      </div>
    </main>
  );
}
