"use client";

/**
 * Messages — the SAME inbox as in-game.
 *
 * Threads, history, sending and read state all go through the accounts
 * worker's /fluxsocial/messages/* routes onto the game's own chat tables
 * (see src/services/game-messages.ts). A message sent here appears in the
 * game (live push), a message sent in-game appears here on the next poll
 * (3s open thread / 5s list, paused while the tab is hidden), and opening
 * a thread here moves the same read pointer the game moves.
 */

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Image as ImageIcon,
  Loader2,
  Mail,
  PenSquare,
  Search,
  Send,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/auth-context";
import {
  canMessageThread,
  findGamePlayerByUsername,
  FRIENDS_ONLY_MESSAGE,
  GameMessagesError,
  getGamePlayers,
  getGameThread,
  isThreadUnread,
  listGameFriends,
  listGameThreads,
  markGameThreadRead,
  mergeMessages,
  messagePreviewText,
  myGameAccountId,
  openGameThread,
  renderMentions,
  sendGameMessage,
  type GameMessage,
  type GamePlayer,
  type GameThread,
} from "@/services/game-messages";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import "@/styles/flux-messages.css";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function toMs(iso: string): number {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}
function sameDay(a: number, b: number): boolean {
  const da = new Date(a);
  const db = new Date(b);
  return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate();
}
function formatClock(ms: number): string {
  return ms ? new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
}
function formatListTime(ms: number): string {
  if (!ms) return "";
  const now = Date.now();
  if (sameDay(ms, now)) return formatClock(ms);
  if (sameDay(ms, now - 86400000)) return "Yesterday";
  if (now - ms < 7 * 86400000) return new Date(ms).toLocaleDateString([], { weekday: "short" });
  const d = new Date(ms);
  return d.toLocaleDateString([], {
    month: "numeric",
    day: "numeric",
    ...(d.getFullYear() === new Date(now).getFullYear() ? {} : { year: "2-digit" }),
  });
}
function formatDayLabel(ms: number): string {
  if (!ms) return "";
  const now = Date.now();
  if (sameDay(ms, now)) return "Today";
  if (sameDay(ms, now - 86400000)) return "Yesterday";
  if (now - ms < 7 * 86400000) return new Date(ms).toLocaleDateString([], { weekday: "long" });
  return new Date(ms).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
}

function PlayerAvatar({ player, name, small }: { player?: GamePlayer | null; name: string; small?: boolean }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className={`fm-avatar${small ? " sm" : ""}`} aria-hidden="true">
      {player?.avatarUrl && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={player.avatarUrl} alt="" onError={() => setBroken(true)} />
      ) : (
        (name.trim()[0] || "?").toUpperCase()
      )}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function MessagesPage() {
  return (
    <Suspense fallback={<div className="flux-messages" aria-label="Loading messages" />}>
      <MessagesInner />
    </Suspense>
  );
}

function MessagesInner() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const deepThread = Number(searchParams.get("thread")) || null;
  const deepPlayer = Number(searchParams.get("player")) || null;
  const deepTo = searchParams.get("to");
  const sharedPostId = searchParams.get("post");
  const sharedStoryId = searchParams.get("story");

  const [me, setMe] = useState<number | null>(() => myGameAccountId());
  const [threads, setThreads] = useState<GameThread[]>([]);
  const [players, setPlayers] = useState<Map<number, GamePlayer>>(new Map());
  const [activeId, setActiveId] = useState<number | null>(deepThread);
  const [messages, setMessages] = useState<GameMessage[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<GamePlayer[]>([]);
  const [searching, setSearching] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeSearch, setComposeSearch] = useState("");
  const [composeResults, setComposeResults] = useState<GamePlayer[]>([]);
  const [selected, setSelected] = useState<GamePlayer[]>([]);
  const [groupName, setGroupName] = useState("");
  const [opening, setOpening] = useState(false);
  // Friends-only messaging: actual game friends, null while unknown
  // (older backend without /friends — server still enforces on send).
  const [friends, setFriends] = useState<GamePlayer[] | null>(null);
  const friendIds = useMemo(
    () => (friends ? new Set(friends.map((f) => f.accountId)) : null),
    [friends]
  );
  const bottomRef = useRef<HTMLDivElement>(null);
  const activeIdRef = useRef<number | null>(activeId);
  activeIdRef.current = activeId;
  const deepLinkHandled = useRef(false);

  const nameOf = useCallback(
    (id: number) => players.get(id)?.displayName || players.get(id)?.username || `Player ${id}`,
    [players]
  );
  const namesMap = useMemo(
    () => new Map([...players.values()].map((p) => [p.accountId, p.username || p.displayName])),
    [players]
  );

  const threadTitle = useCallback(
    (thread: GameThread): string => {
      if (thread.chatThreadName.trim()) return thread.chatThreadName.trim();
      const others = thread.playerIds.filter((id) => id !== me);
      if (others.length === 0) return "Chat";
      if (thread.chatThreadType === 2) return `Party · ${others.map(nameOf).join(", ")}`;
      return others.map(nameOf).join(", ");
    },
    [me, nameOf]
  );

  const ensurePlayers = useCallback(async (ids: number[]) => {
    const missing = [...new Set(ids.filter((id) => id > 0))];
    if (missing.length === 0) return;
    setPlayers((prev) => {
      const need = missing.filter((id) => !prev.has(id));
      if (need.length) {
        void getGamePlayers(need).then((found) => {
          if (found.size) setPlayers((p) => new Map([...p, ...found]));
        });
      }
      return prev;
    });
  }, []);

  const refreshThreads = useCallback(async () => {
    const { me: myId, threads: list } = await listGameThreads(50);
    setMe(myId);
    setThreads(list);
    void ensurePlayers(list.flatMap((t) => t.playerIds));
    return list;
  }, [ensurePlayers]);

  const refreshActive = useCallback(
    async (threadId: number) => {
      const { thread, messages: page } = await getGameThread(threadId, { limit: 50 });
      if (activeIdRef.current !== threadId) return;
      setThreads((prev) => {
        const rest = prev.filter((t) => t.chatThreadId !== threadId);
        return [thread, ...rest].sort(
          (a, b) => (b.latestMessage?.chatMessageId ?? 0) - (a.latestMessage?.chatMessageId ?? 0)
        );
      });
      setMessages((prev) => mergeMessages(prev.filter((m) => m.chatThreadId === threadId), page));
      setHasOlder((prev) => prev || page.length >= 50);
      void ensurePlayers([...thread.playerIds, ...page.map((m) => m.senderPlayerId)]);
      // Opening/reading here moves the shared read pointer — the game
      // sees this thread as read too.
      const latest = page[page.length - 1];
      if (latest && latest.chatMessageId > thread.lastReadMessageId) {
        void markGameThreadRead(threadId, latest.chatMessageId).catch(() => undefined);
        setThreads((prev) =>
          prev.map((t) =>
            t.chatThreadId === threadId
              ? { ...t, lastReadMessageId: latest.chatMessageId, unreadCount: 0 }
              : t
          )
        );
      }
    },
    [ensurePlayers]
  );

  /* Initial load + deep links (?thread=, ?player=, ?to=). */
  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    (async () => {
      try {
        await refreshThreads();
        void listGameFriends()
          .then(({ friends: list }) => {
            setFriends(list);
            setPlayers((prev) => {
              const next = new Map(prev);
              for (const f of list) next.set(f.accountId, f);
              return next;
            });
          })
          .catch(() => setFriends(null));
        if (cancelled) return;
        setError(null);
        if (!deepLinkHandled.current && (deepPlayer || deepTo)) {
          deepLinkHandled.current = true;
          const target = deepPlayer
            ? (await getGamePlayers([deepPlayer])).get(deepPlayer) ?? null
            : deepTo
              ? await findGamePlayerByUsername(deepTo)
              : null;
          if (cancelled) return;
          if (target && target.accountId !== myGameAccountId()) {
            // Friends-only: never open/create a DM with a non-friend.
            const knownFriends = await listGameFriends()
              .then(({ friends: list }) => new Set(list.map((f) => f.accountId)))
              .catch(() => null);
            if (knownFriends && !knownFriends.has(target.accountId)) {
              toast.error(
                `You can only message friends — add @${target.username} as a friend in Flux Rec first.`
              );
              router.replace("/messages");
              return;
            }
            const { thread } = await openGameThread([target.accountId]);
            if (cancelled) return;
            setPlayers((p) => new Map(p).set(target.accountId, target));
            setActiveId(thread.chatThreadId);
            router.replace(`/messages?thread=${thread.chatThreadId}`);
            await refreshThreads();
          } else if (deepTo) {
            toast.error(`No Flux Rec player called @${deepTo}`);
          }
        }
        if (sharedPostId || sharedStoryId) {
          const origin = window.location.origin;
          setText((prev) =>
            prev ||
            (sharedPostId
              ? `Check this post: ${origin}/post?id=${encodeURIComponent(sharedPostId)}`
              : "Check this story on Flux!")
          );
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load your messages.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, authLoading]);

  useEffect(() => {
    setActiveId(deepThread);
  }, [deepThread]);

  /* Load the open thread, then poll it (in-game messages appear here). */
  useEffect(() => {
    if (!activeId || !user) return;
    setMessages([]);
    setHasOlder(false);
    refreshActive(activeId).catch((err) => {
      if (err instanceof GameMessagesError && err.status === 404) {
        setError(err.message);
      } else {
        toast.error(err instanceof Error ? err.message : "Could not open that conversation");
      }
    });
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && activeIdRef.current) {
        void refreshActive(activeIdRef.current).catch(() => undefined);
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [activeId, user, refreshActive]);

  /* Poll the list so new in-game threads/unread land without a refresh. */
  useEffect(() => {
    if (!user) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshThreads().catch(() => undefined);
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [user, refreshThreads]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, activeId]);

  /* Friends-only: search/compose only ever list actual game friends. */
  const filterFriends = useCallback(
    (query: string) => {
      const q = query.trim().replace(/^@/, "").toLowerCase();
      const pool = friends ?? [];
      return pool
        .filter(
          (f) =>
            !q ||
            f.username.toLowerCase().includes(q) ||
            f.displayName.toLowerCase().includes(q)
        )
        .slice(0, 30);
    },
    [friends]
  );
  useEffect(() => {
    setResults(search.trim() ? filterFriends(search).slice(0, 8) : []);
    setSearching(false);
  }, [search, filterFriends]);
  useEffect(() => {
    setComposeResults(filterFriends(composeSearch).slice(0, 30));
  }, [composeSearch, filterFriends, composeOpen]);

  const openWith = async (targets: GamePlayer[], name?: string) => {
    if (opening || targets.length === 0) return;
    setOpening(true);
    try {
      const { thread } = await openGameThread(
        targets.map((p) => p.accountId),
        { name }
      );
      setPlayers((prev) => {
        const next = new Map(prev);
        for (const p of targets) next.set(p.accountId, p);
        return next;
      });
      setSearch("");
      setResults([]);
      setComposeOpen(false);
      setSelected([]);
      setComposeSearch("");
      setGroupName("");
      setActiveId(thread.chatThreadId);
      router.replace(`/messages?thread=${thread.chatThreadId}`);
      await refreshThreads();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not start that chat");
    } finally {
      setOpening(false);
    }
  };

  const onSend = async () => {
    const clean = text.trim();
    if (!clean || !activeId || sending) return;
    setSending(true);
    const pendingId = -Date.now();
    const optimistic: GameMessage = {
      chatMessageId: pendingId,
      chatThreadId: activeId,
      senderPlayerId: me ?? 0,
      timeSent: new Date().toISOString(),
      contents: "",
      moderationState: 0,
      text: clean,
      type: 0,
      attachment: null,
      system: false,
    };
    setMessages((prev) => [...prev, optimistic]);
    setText("");
    try {
      const sent = await sendGameMessage(activeId, clean);
      setMessages((prev) =>
        mergeMessages(
          prev.filter((m) => m.chatMessageId !== pendingId),
          [sent]
        )
      );
      void refreshThreads().catch(() => undefined);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.chatMessageId !== pendingId));
      setText(clean);
      toast.error(err instanceof Error ? err.message : "Message failed to send");
    } finally {
      setSending(false);
    }
  };

  const loadOlder = async () => {
    if (!activeId || messages.length === 0) return;
    const oldest = messages.find((m) => m.chatMessageId > 0);
    if (!oldest) return;
    try {
      const { messages: page } = await getGameThread(activeId, {
        limit: 50,
        before: oldest.chatMessageId,
      });
      setMessages((prev) => mergeMessages(prev, page));
      setHasOlder(page.length >= 50);
      void ensurePlayers(page.map((m) => m.senderPlayerId));
    } catch {
      toast.error("Could not load older messages");
    }
  };

  const active = threads.find((t) => t.chatThreadId === activeId) ?? null;
  const activeOthers = active ? active.playerIds.filter((id) => id !== me) : [];
  const activeTitle = active ? threadTitle(active) : "Chat";
  const activeSub = active
    ? activeOthers.length === 1
      ? `@${players.get(activeOthers[0])?.username || "player"} · same chat as in-game`
      : `${active.playerIds.length} people · same chat as in-game`
    : "";

  const groups = useMemo(() => {
    const out: { senderId: number; items: GameMessage[] }[] = [];
    for (const message of messages) {
      const last = out[out.length - 1];
      const ms = toMs(message.timeSent);
      const lastMs = last ? toMs(last.items[last.items.length - 1].timeSent) : 0;
      if (
        last &&
        !message.system &&
        last.senderId === message.senderPlayerId &&
        ms - lastMs < 5 * 60 * 1000 &&
        sameDay(ms, lastMs)
      ) {
        last.items.push(message);
      } else {
        out.push({ senderId: message.senderPlayerId, items: [message] });
      }
    }
    return out;
  }, [messages]);

  if (!authLoading && !user) {
    return (
      <main className="flux-messages">
        <div className="fm-placeholder" style={{ flex: 1 }}>
          <div>
            <span className="fm-big-icon"><Mail size={30} /></span>
            <h2>Your game messages</h2>
            <p>Sign in with your Flux Rec account to read and send the same messages as in-game.</p>
            <button type="button" className="fm-btn-blue" onClick={() => router.push("/login?next=/messages")}>
              Sign in
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className={`flux-messages${activeId ? " has-active" : ""}`}>
      {/* ---------------- Thread list ---------------- */}
      <section className="fm-list" aria-label="Conversations">
        <header className="fm-list-head">
          <h1>Messages</h1>
          <button type="button" className="fm-icon-btn" aria-label="New message" onClick={() => setComposeOpen(true)}>
            <PenSquare size={21} />
          </button>
        </header>
        <p className="fm-sync-note">
          <strong>Synced with Flux Rec</strong> — same inbox as in-game, both ways.
        </p>
        <div className="fm-search">
          <Search size={17} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search friends"
            aria-label="Search friends"
          />
        </div>
        {search.trim() ? (
          <ul className="fm-results">
            {searching ? (
              <li style={{ padding: "12px 14px", color: "var(--fm-grey)", fontSize: 14 }}>Searching friends…</li>
            ) : results.length === 0 ? (
              <li style={{ padding: "12px 14px", color: "var(--fm-grey)", fontSize: 14 }}>
                No friend matches “{search.trim()}” — you can only message friends.
              </li>
            ) : (
              results.map((player) => (
                <li key={player.accountId}>
                  <button type="button" onClick={() => void openWith([player])} disabled={opening}>
                    <PlayerAvatar player={player} name={player.displayName} small />
                    <span className="fm-thread-main">
                      <span className="fm-thread-name">{player.displayName}</span>
                      <span className="fm-thread-preview"><span>@{player.username}</span></span>
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        ) : null}

        <div className="fm-scroll">
          {loading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="fm-skel">
                <div style={{ width: 48, height: 48, borderRadius: 999 }} />
                <div style={{ flex: 1, height: 44 }} />
              </div>
            ))
          ) : error ? (
            <div className="fm-error" role="alert">
              <strong>Messages unavailable.</strong>
              <br />
              {error}
              <br />
              <button
                type="button"
                className="fm-btn-blue"
                onClick={() => {
                  setLoading(true);
                  refreshThreads()
                    .then(() => setError(null))
                    .catch((err) => setError(err instanceof Error ? err.message : "Still unavailable."))
                    .finally(() => setLoading(false));
                }}
              >
                Try again
              </button>
            </div>
          ) : threads.length === 0 ? (
            <div className="fm-empty">
              <span className="fm-big-icon"><Mail size={28} /></span>
              <h2>No conversations yet</h2>
              <p>Search your friends above, or start a new message — it lands in their game inbox too. You can only message friends.</p>
              <button type="button" className="fm-btn-blue" onClick={() => setComposeOpen(true)}>
                <PenSquare size={16} /> New message
              </button>
            </div>
          ) : (
            threads.map((thread) => {
              const title = threadTitle(thread);
              const others = thread.playerIds.filter((id) => id !== me);
              const lead = others.length === 1 ? players.get(others[0]) : null;
              const latest = thread.latestMessage;
              const unread = isThreadUnread(thread, me);
              const preview = latest
                ? latest.system
                  ? renderMentions(messagePreviewText(latest), namesMap)
                  : `${latest.senderPlayerId === me ? "You: " : others.length > 1 ? `${nameOf(latest.senderPlayerId)}: ` : ""}${renderMentions(messagePreviewText(latest), namesMap)}`
                : "Say hello";
              return (
                <button
                  key={thread.chatThreadId}
                  type="button"
                  onClick={() => {
                    setActiveId(thread.chatThreadId);
                    router.replace(`/messages?thread=${thread.chatThreadId}`);
                  }}
                  className={`fm-thread${activeId === thread.chatThreadId ? " is-active" : ""}${unread ? " is-unread" : ""}`}
                >
                  {others.length > 1 ? (
                    <span className="fm-avatar" aria-hidden="true"><Users size={21} /></span>
                  ) : (
                    <PlayerAvatar player={lead} name={title} />
                  )}
                  <span className="fm-thread-main">
                    <span className="fm-thread-top">
                      <span className="fm-thread-name">{title}</span>
                      {thread.chatThreadType === 2 ? <span className="fm-kind">Party</span> : null}
                      {thread.chatThreadType === 1 ? <span className="fm-kind">Club</span> : null}
                      {latest ? <span className="fm-thread-time">{formatListTime(toMs(latest.timeSent))}</span> : null}
                    </span>
                    <span className="fm-thread-preview">
                      <span>{preview}</span>
                      {unread ? (
                        <span className="fm-unread-badge" aria-label={`${thread.unreadCount || 1} unread`}>
                          {thread.unreadCount > 99 ? "99+" : thread.unreadCount || ""}
                        </span>
                      ) : null}
                    </span>
                  </span>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* ---------------- Conversation ---------------- */}
      <section className="fm-conv" aria-label="Conversation">
        {!activeId ? (
          <div className="fm-placeholder">
            <div>
              <span className="fm-big-icon"><Mail size={30} /></span>
              <h2>Your messages</h2>
              <p>
                Pick a conversation, or message a friend — website and game share
                one inbox, so they&apos;ll see it in-game and you&apos;ll see their replies here.
              </p>
              <button type="button" className="fm-btn-blue" onClick={() => setComposeOpen(true)}>
                <PenSquare size={16} /> New message
              </button>
            </div>
          </div>
        ) : (
          <>
            <header className="fm-conv-head">
              <button
                type="button"
                className="fm-icon-btn fm-back"
                aria-label="Back to conversations"
                onClick={() => {
                  setActiveId(null);
                  router.replace("/messages");
                }}
              >
                <ArrowLeft size={20} />
              </button>
              {activeOthers.length > 1 ? (
                <span className="fm-avatar sm" aria-hidden="true"><Users size={18} /></span>
              ) : (
                <PlayerAvatar player={activeOthers[0] ? players.get(activeOthers[0]) : null} name={activeTitle} small />
              )}
              <div className="fm-conv-title">
                <strong>{activeTitle}</strong>
                <span>{activeSub}</span>
              </div>
            </header>

            <div className="fm-messages">
              <div className="fm-messages-inner">
                {hasOlder ? (
                  <div style={{ textAlign: "center", marginBottom: 8 }}>
                    <button type="button" className="fm-btn-blue" style={{ marginTop: 0 }} onClick={() => void loadOlder()}>
                      Load older messages
                    </button>
                  </div>
                ) : null}
                {messages.length === 0 ? (
                  <div className="fm-empty">
                    <PlayerAvatar player={activeOthers[0] ? players.get(activeOthers[0]) : null} name={activeTitle} />
                    <h2>{activeTitle}</h2>
                    <p>This is the start of your conversation. Messages you send here show up in-game too.</p>
                  </div>
                ) : (
                  groups.map((group, index) => {
                    const first = group.items[0];
                    const ms = toMs(first.timeSent);
                    const prevMs = index > 0 ? toMs(groups[index - 1].items[0].timeSent) : 0;
                    const showDay = ms && (!prevMs || !sameDay(ms, prevMs));
                    if (first.system) {
                      return (
                        <div key={`sys-${first.chatMessageId}`}>
                          {showDay ? <div className="fm-day">{formatDayLabel(ms)}</div> : null}
                          {group.items.map((m) => (
                            <p key={m.chatMessageId} className="fm-system">
                              {renderMentions(m.text, namesMap)}
                            </p>
                          ))}
                        </div>
                      );
                    }
                    const mine = group.senderId === me;
                    const last = group.items[group.items.length - 1];
                    return (
                      <div key={`g-${first.chatMessageId}`}>
                        {showDay ? <div className="fm-day">{formatDayLabel(ms)}</div> : null}
                        <div className={`fm-row${mine ? " mine" : ""}`}>
                          {!mine ? (
                            <PlayerAvatar player={players.get(group.senderId)} name={nameOf(group.senderId)} small />
                          ) : null}
                          <div className="fm-bubbles">
                            {!mine && activeOthers.length > 1 ? (
                              <p className="fm-sender">{nameOf(group.senderId)}</p>
                            ) : null}
                            {group.items.map((m) => (
                              <div
                                key={m.chatMessageId}
                                className={`fm-bubble${m.chatMessageId < 0 ? " is-pending" : ""}${m.attachment ? " has-attachment" : ""}`}
                              >
                                {m.attachment ? (
                                  m.attachment.url ? (
                                    <a
                                      className="fm-attachment-img"
                                      href={m.attachment.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      aria-label="Open photo sent in-game"
                                    >
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img src={m.attachment.url} alt="Photo sent in-game" loading="lazy" />
                                    </a>
                                  ) : (
                                    <span className="fm-attachment">
                                      <ImageIcon size={26} aria-hidden="true" />
                                      <span>
                                        <b>{m.attachment.label}</b>
                                        <small>Open Flux Rec to view it</small>
                                      </span>
                                    </span>
                                  )
                                ) : null}
                                {m.text ? (
                                  <span className="fm-bubble-text">
                                    {renderMentions(m.text, namesMap)}
                                  </span>
                                ) : !m.attachment ? (
                                  "Sent something in-game"
                                ) : null}
                              </div>
                            ))}
                            <p className="fm-meta" style={mine ? { textAlign: "right" } : undefined}>
                              {formatClock(toMs(last.timeSent))}
                              {mine && last.chatMessageId > 0 && active && active.otherReadMessageId >= last.chatMessageId
                                ? " · Read"
                                : ""}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>
            </div>

            {active && !canMessageThread(active, me, friendIds) ? (
              <footer className="fm-composer fm-readonly" role="note">
                <p>
                  <strong>Read-only.</strong> {FRIENDS_ONLY_MESSAGE}
                  {activeOthers.length === 1
                    ? ` Add @${players.get(activeOthers[0])?.username || "them"} as a friend to reply.`
                    : ""}
                </p>
              </footer>
            ) : (
            <footer className="fm-composer">
              <div className="fm-composer-inner">
                <textarea
                  value={text}
                  rows={1}
                  maxLength={2000}
                  onChange={(e) => {
                    setText(e.target.value);
                    const el = e.target;
                    el.style.height = "auto";
                    el.style.height = `${Math.min(el.scrollHeight, 130)}px`;
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void onSend();
                    }
                  }}
                  placeholder="Message…"
                  aria-label="Write a message"
                />
                <button
                  type="button"
                  className="fm-send"
                  onClick={() => void onSend()}
                  disabled={sending || !text.trim()}
                  aria-label="Send message"
                >
                  {sending ? <Loader2 size={19} className="animate-spin" /> : <Send size={19} />}
                </button>
              </div>
            </footer>
            )}
          </>
        )}
      </section>

      {/* ---------------- New message / group ---------------- */}
      <Dialog open={composeOpen} onOpenChange={setComposeOpen}>
        <DialogContent className="fm-dialog max-w-md">
          <DialogHeader>
            <DialogTitle>New message</DialogTitle>
          </DialogHeader>
          <div style={{ display: "grid", gap: 12 }}>
            <p style={{ fontSize: 13.5, color: "var(--fm-grey)", margin: 0 }}>
              Pick a friend for a DM, or several friends for a group chat. You can only
              message friends — same inbox as in-game.
            </p>
            {selected.length > 1 ? (
              <input
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Group name (optional)"
                aria-label="Group name"
              />
            ) : null}
            <input
              value={composeSearch}
              onChange={(e) => setComposeSearch(e.target.value)}
              placeholder="Search your friends"
              aria-label="Search your friends"
            />
            {selected.length ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {selected.map((player) => (
                  <button
                    key={player.accountId}
                    type="button"
                    onClick={() => setSelected((list) => list.filter((p) => p.accountId !== player.accountId))}
                    style={{
                      display: "inline-flex", alignItems: "center", gap: 6, borderRadius: 999,
                      border: "1px solid #1d9bf0", background: "var(--fm-blue-soft)", color: "var(--fm-text)",
                      padding: "5px 11px", fontSize: 13, fontWeight: 700,
                    }}
                  >
                    @{player.username} <X size={13} />
                  </button>
                ))}
              </div>
            ) : null}
            <div style={{ maxHeight: 260, overflowY: "auto", border: "1px solid var(--fm-line)", borderRadius: 14 }}>
              {composeResults.length === 0 ? (
                <p style={{ padding: "18px 14px", textAlign: "center", fontSize: 14, color: "var(--fm-grey)", margin: 0 }}>
                  {friends === null ? "Loading your friends…" : friends.length === 0 ? "No friends yet — add friends in Flux Rec to message them here." : composeSearch.trim() ? "No friend matches that name." : "Your friends"}
                </p>
              ) : (
                composeResults.map((player) => {
                  const isSelected = selected.some((p) => p.accountId === player.accountId);
                  return (
                    <button
                      key={player.accountId}
                      type="button"
                      onClick={() =>
                        setSelected((list) =>
                          isSelected
                            ? list.filter((p) => p.accountId !== player.accountId)
                            : [...list, player]
                        )
                      }
                      style={{
                        display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left",
                        padding: "10px 14px", border: 0, color: "var(--fm-text)",
                        background: isSelected ? "rgba(29,155,240,.16)" : "transparent",
                      }}
                    >
                      <PlayerAvatar player={player} name={player.displayName} small />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <strong style={{ display: "block", fontSize: 14.5 }}>{player.displayName}</strong>
                        <span style={{ display: "block", fontSize: 12.5, color: "var(--fm-grey)" }}>@{player.username}</span>
                      </span>
                      {isSelected ? <span style={{ color: "#1d9bf0", fontWeight: 900 }}>✓</span> : null}
                    </button>
                  );
                })
              )}
            </div>
            <button
              type="button"
              className="fm-btn-blue"
              style={{ justifyContent: "center", marginTop: 0 }}
              disabled={selected.length === 0 || opening}
              onClick={() => void openWith(selected, selected.length > 1 ? groupName : undefined)}
            >
              {opening ? <Loader2 size={16} className="animate-spin" /> : null}
              {selected.length > 1 ? "Create group chat" : "Start chat"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}
