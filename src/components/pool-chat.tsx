"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { fetchWithSession, SessionUnavailableError } from "@/lib/auth-session";
import { dateFormat } from "@/lib/date-format.js";
import { HapticTap } from "@/components/haptic-tap";
import { haptic } from "@/lib/haptics-client";

export type Message = {
  id: string;
  body: string;
  canDelete: boolean;
  createdAt: string;
  isDeleted: boolean;
  isModerator: boolean;
  playerName: string;
};

// Kept intentionally compact: these cover the reactions players actually use
// around picks, bad beats, wins, and chirping without turning the composer into
// an endless emoji catalogue. Avoid newer/poorly-supported glyphs so every
// option renders cleanly on the phones the pool is most likely to use.
// Chat refreshes on return to the tab and every three minutes while visible;
// every player-facing page mounts it, so a faster poll was the largest steady
// source of Vercel active CPU.
const CHAT_REFRESH_MS = 3 * 60_000;

const EMOJI_GROUPS = [
  { label: "Reactions and faces", emojis: ["😀", "😂", "🤣", "😭", "😤", "😮", "😳", "🤔", "😏", "😎", "🤡", "💀", "😈", "😬"] },
  { label: "Hands, arms, and eyes", emojis: ["👀", "👍", "👎", "👏", "🙌", "🙏", "👊", "🤞", "👌", "💪", "👆", "👇", "👉", "👈", "🖕", "🤝"] },
  { label: "Game day", emojis: ["🏈", "🏆", "🎯", "🚨", "🔥", "💰", "💸", "🍀", "👑", "🐐", "💎", "📈", "📉", "🎉", "🍻"] },
  { label: "Quick marks", emojis: ["✅", "❌", "⚡", "💯", "⏰", "🚩", "📣", "💥", "⭐", "🎲", "🃏", "🧨"] },
];

function messageDateTime(value: string) {
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return "Time unavailable";
  return dateFormat("en-US", {
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    month: "short",
    timeZone: "America/New_York",
    timeZoneName: "short",
  }).format(timestamp);
}

/** `open`: the chat is on screen (the dock always is; the clubhouse's sheet only while it is up). Only an open chat's reads count as read. */
type Props = { onHide?: () => void; initialMessages?: Message[] | null; open?: boolean };

export default function PoolChat({ onHide, initialMessages = null, open = true }: Props) {
  const openRef = useRef(open);
  // Messages read ahead (the clubhouse does) open the chat already full; it still reads them again at once.
  const [messages, setMessages] = useState<Message[]>(initialMessages ?? []);
  const [draft, setDraft] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [loading, setLoading] = useState(!initialMessages);
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const loadMessages = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const response = await fetchWithSession(openRef.current ? "/api/pool-chat?seen=1" : "/api/pool-chat");
      const data = await response.json() as { error?: string; messages?: Message[] };
      if (!response.ok) throw new Error(data.error ?? "Pool chat could not be loaded.");
      setMessages(data.messages ?? []);
      setError("");
    } catch (reason) {
      if (reason instanceof SessionUnavailableError) window.location.replace("/login");
      else if (!quiet) setError(reason instanceof Error ? reason.message : "Pool chat could not be loaded.");
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  // Opening the chat reads it again at once, and that read marks it read (the clubhouse's envelope comes off).
  useEffect(() => {
    const opened = open && !openRef.current;
    openRef.current = open;
    if (!opened) return;
    const read = window.setTimeout(() => void loadMessages(true), 0);
    return () => window.clearTimeout(read);
  }, [open, loadMessages]);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => void loadMessages(Boolean(initialMessages)), 0);
    const refresh = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadMessages(true);
    }, CHAT_REFRESH_MS);
    const refreshOnVisibility = () => {
      if (document.visibilityState === "visible") void loadMessages(true);
    };
    document.addEventListener("visibilitychange", refreshOnVisibility);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(refresh);
      document.removeEventListener("visibilitychange", refreshOnVisibility);
    };
  }, [loadMessages]);   // eslint-disable-line react-hooks/exhaustive-deps -- initialMessages only seeds the first read

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.trim() || sending) return;
    setSending(true);
    setError("");
    try {
      const response = await fetchWithSession("/api/pool-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: draft }),
      });
      const data = await response.json() as { error?: string; messages?: Message[] };
      if (!response.ok) throw new Error(data.error ?? "Your message could not be sent.");
      setMessages(data.messages ?? []);
      setDraft("");
      setShowEmojiPicker(false);
    } catch (reason) {
      if (reason instanceof SessionUnavailableError) window.location.replace("/login");
      else setError(reason instanceof Error ? reason.message : "Your message could not be sent.");
    } finally {
      setSending(false);
    }
  }

  async function deleteMessage(messageId: string) {
    if (deletingId) return;
    setDeletingId(messageId);
    setError("");
    try {
      const response = await fetchWithSession("/api/pool-chat", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId }),
      });
      const data = await response.json() as { error?: string; messages?: Message[] };
      if (!response.ok) throw new Error(data.error ?? "That message could not be removed.");
      setMessages(data.messages ?? []);
    } catch (reason) {
      if (reason instanceof SessionUnavailableError) window.location.replace("/login");
      else setError(reason instanceof Error ? reason.message : "That message could not be removed.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section aria-label="Pool chat" className="pool-chat border-y-2 px-4 py-3 sm:px-5">
      <form className="pool-chat-composer mb-3 border-b pb-2" onSubmit={sendMessage}>
        <label className="sr-only" htmlFor="pool-chat-message">Write a message</label>
        <div className="mb-2 flex items-center gap-2">
          <button aria-expanded={showEmojiPicker} className={`rounded-full border px-2 py-1 text-sm transition ${showEmojiPicker ? "border-[#2b7773] bg-[#e5f2ef]" : "border-[#9b9284] bg-(color:--themed-bg-26) hover:border-[#2b7773]"}`} onClick={() => setShowEmojiPicker((current) => !current)} type="button">🙂 <span className="sr-only">Choose an emoji</span></button>
        </div>
        {showEmojiPicker ? <div aria-label="Emoji picker" className="mb-3 space-y-1.5 border-y border-[#d6cdbd] py-2.5">{EMOJI_GROUPS.map((group) => <div aria-label={group.label} className="flex flex-wrap gap-1" key={group.label} role="group">{group.emojis.map((emoji) => <button aria-label={`Add ${emoji}`} className="rounded border border-transparent px-1 text-base transition hover:-translate-y-px hover:border-[#2b7773] hover:bg-(color:--themed-bg-15)" key={emoji} onClick={() => setDraft((current) => `${current}${emoji}`)} title={emoji} type="button">{emoji}</button>)}</div>)}</div> : null}
        <div className="flex gap-2"><input className="pool-chat-input min-w-0 flex-1 border px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-[#00756e]" id="pool-chat-message" maxLength={280} onChange={(event) => setDraft(event.target.value)} placeholder="Message the pool..." value={draft} /><button className="relative bg-[#2b7773] px-4 text-sm font-bold text-white transition hover:bg-[#1e625e] disabled:cursor-not-allowed disabled:bg-(color:--fill-muted-solid)" disabled={!draft.trim() || sending} onClick={() => haptic("tick")} type="submit">{sending ? "Sending..." : "Send"}<HapticTap /></button></div>
        <div className="pool-chat-note mt-1 flex justify-between gap-3 text-[10px]"><span>{error}</span><div className="flex items-center gap-2"><button className="pool-chat-hide" onClick={onHide} type="button">Hide chat</button><span>{draft.length}/280</span></div></div>
      </form>

      <div aria-live="polite" className="max-h-[21.5rem] overflow-y-auto">
        {loading ? <p className="pool-chat-empty py-3 text-sm">Opening chat...</p> : null}
        {!loading && !messages.length ? <p className="pool-chat-empty py-3 text-sm">No messages yet.</p> : null}
        {[...messages].reverse().map((message) => <article className={`pool-chat-message ${message.isDeleted ? "is-deleted" : ""} ${message.isModerator ? "is-moderator" : ""}`} key={message.id}>
          <p className="pool-chat-body min-w-0 whitespace-pre-wrap break-words text-sm leading-5">{message.isDeleted ? "Message removed." : message.body}</p>
          <div className="pool-chat-message-meta">{message.playerName === "Commissioner" ? null : <strong className="font-serif">{message.playerName}</strong>}{message.isModerator ? <span>MOD</span> : null}<time dateTime={message.createdAt} title={messageDateTime(message.createdAt)}>{messageDateTime(message.createdAt)}</time>{message.canDelete ? <button aria-label={`Delete ${message.playerName}'s message`} disabled={deletingId === message.id} onClick={() => void deleteMessage(message.id)} type="button">{deletingId === message.id ? "REMOVING" : "DELETE"}</button> : null}</div>
        </article>)}
      </div>

    </section>
  );
}
