/**
 * Flux Rec in-game messages, from the website.
 *
 * ONE inbox: these are the exact threads the game client shows
 * (chat worker `message_thread` / `thread_member` / `message` tables on the
 * shared D1). The website cannot call the chat worker directly — it only
 * accepts the game client's JWT and serves no CORS — so the accounts worker
 * exposes the same tables to the website session under
 * `/fluxsocial/messages/*` (see docs/fluxsocial-messages-server.md for the
 * server module + deploy route). Sending here posts the same envelope the
 * game posts (`{"Type":0,"Version":1,"Data":"…"}`) and pushes
 * ChatMessageReceived to every member, so a website message lands in-game
 * live; in-game messages appear here on the next poll. Read state is the
 * shared per-member `last_read_message_id`, so read/unread is consistent
 * on both surfaces.
 *
 * Player lookup reuses the accounts worker's public endpoints
 * (`/account/search`, `/account/bulk`), which cover game-only accounts —
 * every Flux account is a game account.
 */

import {
  ensureFluxConnection,
  gameAvatarUrl,
  getFluxRecApiBase,
  readStoredFluxAccount,
  readStoredFluxToken,
} from "@/services/fluxrec-pairing";

export interface GamePlayer {
  accountId: number;
  username: string;
  displayName: string;
  profileImage: string | null;
  avatarUrl: string | null;
  isJunior?: boolean;
}

export interface GameMessage {
  chatMessageId: number;
  chatThreadId: number;
  senderPlayerId: number;
  timeSent: string;
  /** Raw client envelope, exactly as stored. */
  contents: string;
  moderationState: number;
  /** Plain text parsed out of the envelope ("" for non-text payloads). */
  text: string;
  /** Envelope Type (0 = text). Null when contents isn't an envelope. */
  type: number | null;
  /** System notice (started/joined/left chat), sender -5 in game. */
  system: boolean;
}

export interface GameThread {
  chatThreadId: number;
  chatThreadName: string;
  /** 0 Player (DM/group), 1 Club, 2 Party — the game's ChatThreadType. */
  chatThreadType: number;
  playerIds: number[];
  lastReadMessageId: number;
  latestMessage: GameMessage | null;
  snoozedUntil: string | null;
  isFavorited: boolean;
  /** Server-counted unread (messages after my read pointer, not mine). */
  unreadCount: number;
  /** Furthest message every OTHER member has read (for "Read" receipts). */
  otherReadMessageId: number;
}

export class GameMessagesError extends Error {
  readonly status: number | null;
  /** True when the accounts worker has no /fluxsocial/messages routes yet. */
  readonly backendMissing: boolean;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "GameMessagesError";
    this.status = status;
    this.backendMissing = status === 404;
  }
}

export const SYSTEM_SENDER_ID = -5;
export const MAX_MESSAGE_LENGTH = 2000;

/** Parse the client envelope into display text. Pure — unit-tested. */
export function parseMessageText(contents: string): { text: string; type: number | null } {
  const raw = typeof contents === "string" ? contents : "";
  try {
    const parsed = JSON.parse(raw) as { Type?: unknown; Data?: unknown };
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const type = typeof parsed.Type === "number" ? parsed.Type : null;
      let data = typeof parsed.Data === "string" ? parsed.Data : "";
      // Version-2 envelopes prefix Data with "<=>".
      if (data.startsWith("<=>")) data = data.slice(3);
      return { text: data, type };
    }
  } catch {
    /* plain-text contents (hand-written rows) render as themselves */
  }
  return { text: raw, type: null };
}

/** The envelope the game client sends for a plain text message. */
export function textEnvelope(text: string): string {
  return JSON.stringify({ Type: 0, Version: 1, Data: text });
}

/** Replace `<@U123>` mention tokens with names we know. Pure. */
export function renderMentions(text: string, names: Map<number, string>): string {
  return text.replace(/<@U(\d+)>/g, (_m, id: string) => {
    const name = names.get(Number(id));
    return name ? `@${name}` : "@player";
  });
}

export function isThreadUnread(thread: GameThread, myId: number | null): boolean {
  if (thread.unreadCount > 0) return true;
  const latest = thread.latestMessage;
  return Boolean(
    latest &&
      latest.senderPlayerId !== myId &&
      latest.senderPlayerId !== SYSTEM_SENDER_ID &&
      latest.chatMessageId > thread.lastReadMessageId
  );
}

/** Merge a polled page into what we show, deduped by id, oldest→newest. Pure. */
export function mergeMessages(current: GameMessage[], incoming: GameMessage[]): GameMessage[] {
  const byId = new Map<number, GameMessage>();
  for (const m of current) if (m.chatMessageId > 0) byId.set(m.chatMessageId, m);
  for (const m of incoming) if (m.chatMessageId > 0) byId.set(m.chatMessageId, m);
  return [...byId.values()].sort((a, b) => a.chatMessageId - b.chatMessageId);
}

function toMessage(raw: Record<string, unknown>): GameMessage {
  const contents = typeof raw.contents === "string" ? raw.contents : "";
  const { text, type } = parseMessageText(contents);
  const senderPlayerId = Number(raw.senderPlayerId) || 0;
  return {
    chatMessageId: Number(raw.chatMessageId) || 0,
    chatThreadId: Number(raw.chatThreadId) || 0,
    senderPlayerId,
    timeSent: typeof raw.timeSent === "string" ? raw.timeSent : "",
    contents,
    moderationState: Number(raw.moderationState) || 0,
    text,
    type,
    system: senderPlayerId === SYSTEM_SENDER_ID,
  };
}

function toThread(raw: Record<string, unknown>): GameThread {
  const latest = raw.latestMessage as Record<string, unknown> | null | undefined;
  return {
    chatThreadId: Number(raw.chatThreadId) || 0,
    chatThreadName: typeof raw.chatThreadName === "string" ? raw.chatThreadName : "",
    chatThreadType: Number(raw.chatThreadType) || 0,
    playerIds: Array.isArray(raw.playerIds) ? raw.playerIds.map(Number).filter((n) => n > 0) : [],
    lastReadMessageId: Number(raw.lastReadMessageId) || 0,
    latestMessage: latest ? toMessage(latest) : null,
    snoozedUntil: typeof raw.snoozedUntil === "string" ? raw.snoozedUntil : null,
    isFavorited: raw.isFavorited === true,
    unreadCount: Number(raw.unreadCount) || 0,
    otherReadMessageId: Number(raw.otherReadMessageId) || 0,
  };
}

function toPlayer(raw: Record<string, unknown>): GamePlayer {
  const profileImage = typeof raw.profileImage === "string" ? raw.profileImage : null;
  return {
    accountId: Number(raw.accountId) || 0,
    username: typeof raw.username === "string" ? raw.username : "",
    displayName:
      (typeof raw.displayName === "string" && raw.displayName) ||
      (typeof raw.username === "string" ? raw.username : "Player"),
    profileImage,
    avatarUrl: gameAvatarUrl(profileImage),
    isJunior: raw.isJunior === true,
  };
}

async function sessionToken(): Promise<string> {
  let token = readStoredFluxToken();
  if (!token) {
    await ensureFluxConnection().catch(() => null);
    token = readStoredFluxToken();
  }
  if (!token) {
    throw new GameMessagesError(
      "Sign in with your Flux Rec account to see your game messages.",
      401
    );
  }
  return token;
}

export function myGameAccountId(): number | null {
  return readStoredFluxAccount()?.accountId ?? null;
}

async function request<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const base = getFluxRecApiBase();
  if (!base) throw new GameMessagesError("The Flux Rec backend isn't configured.");
  const token = await sessionToken();
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      method: init?.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
        ? AbortSignal.timeout(20000)
        : undefined,
    });
  } catch {
    throw new GameMessagesError("Couldn't reach Flux Rec messages. Check your connection and try again.");
  }
  const body = (await res.json().catch(() => null)) as
    | (T & { error?: string })
    | { error?: string }
    | null;
  if (!res.ok) {
    if (res.status === 404) {
      throw new GameMessagesError(
        "Game messages aren't live on the website yet — the backend update is still rolling out. Your in-game inbox is untouched.",
        404
      );
    }
    if (res.status === 401) {
      throw new GameMessagesError("Your Flux Rec session expired. Sign in again to see your messages.", 401);
    }
    throw new GameMessagesError(
      (body && "error" in body && body.error) || `Messages request failed (${res.status}).`,
      res.status
    );
  }
  return body as T;
}

/** My in-game thread list, newest first — same list the game shows. */
export async function listGameThreads(limit = 50): Promise<{ me: number; threads: GameThread[] }> {
  const body = await request<{ me: number; threads: Record<string, unknown>[] }>(
    `/fluxsocial/messages/threads?limit=${limit}`
  );
  return { me: Number(body.me) || 0, threads: (body.threads ?? []).map(toThread) };
}

/** One thread + a page of its messages (newest first from the server). */
export async function getGameThread(
  threadId: number,
  opts: { limit?: number; before?: number } = {}
): Promise<{ thread: GameThread; messages: GameMessage[] }> {
  const params = new URLSearchParams({ limit: String(opts.limit ?? 50) });
  if (opts.before) params.set("before", String(opts.before));
  const body = await request<{ thread: Record<string, unknown>; messages: Record<string, unknown>[] }>(
    `/fluxsocial/messages/threads/${threadId}?${params}`
  );
  return {
    thread: toThread(body.thread),
    messages: (body.messages ?? []).map(toMessage).sort((a, b) => a.chatMessageId - b.chatMessageId),
  };
}

/**
 * Open (or reuse) the thread with exactly these players — the game's
 * GetChatBetweenPlayers. With `text`, also posts the first message.
 */
export async function openGameThread(
  playerIds: number[],
  opts: { text?: string; name?: string } = {}
): Promise<{ thread: GameThread; message: GameMessage | null; created: boolean }> {
  const body = await request<{
    thread: Record<string, unknown>;
    message: Record<string, unknown> | null;
    created: boolean;
  }>("/fluxsocial/messages/threads", {
    method: "POST",
    body: { playerIds, text: opts.text?.trim() || undefined, name: opts.name?.trim() || undefined },
  });
  return {
    thread: toThread(body.thread),
    message: body.message ? toMessage(body.message) : null,
    created: body.created === true,
  };
}

/** Send to an existing thread. Lands in-game live (ChatMessageReceived push). */
export async function sendGameMessage(threadId: number, text: string): Promise<GameMessage> {
  const clean = text.trim().slice(0, MAX_MESSAGE_LENGTH);
  if (!clean) throw new GameMessagesError("Write a message first.");
  const body = await request<{ message: Record<string, unknown> }>(
    `/fluxsocial/messages/threads/${threadId}`,
    { method: "POST", body: { text: clean } }
  );
  return toMessage(body.message);
}

/** Move my read pointer — the same pointer the game moves. */
export async function markGameThreadRead(threadId: number, messageId?: number): Promise<void> {
  await request(`/fluxsocial/messages/threads/${threadId}/read`, {
    method: "POST",
    body: messageId ? { messageId } : {},
  });
}

/** Public player lookup by id (accounts worker, CORS-open, game-only incl.). */
export async function getGamePlayers(ids: number[]): Promise<Map<number, GamePlayer>> {
  const unique = [...new Set(ids.filter((id) => id > 0))];
  const out = new Map<number, GamePlayer>();
  const base = getFluxRecApiBase();
  if (!base || unique.length === 0) return out;
  for (let i = 0; i < unique.length; i += 50) {
    const chunk = unique.slice(i, i + 50);
    try {
      const res = await fetch(`${base}/account/bulk?${chunk.map((id) => `id=${id}`).join("&")}`);
      if (!res.ok) continue;
      const rows = (await res.json()) as Record<string, unknown>[];
      for (const row of rows) {
        const player = toPlayer(row);
        if (player.accountId > 0) out.set(player.accountId, player);
      }
    } catch {
      /* names are display sugar; ids still render */
    }
  }
  return out;
}

/** Username prefix search over ALL game accounts (game-only included). */
export async function searchGamePlayers(name: string): Promise<GamePlayer[]> {
  const base = getFluxRecApiBase();
  const query = name.trim().replace(/^@/, "");
  if (!base || !query) return [];
  const res = await fetch(`${base}/account/search?name=${encodeURIComponent(query)}`);
  if (!res.ok) throw new GameMessagesError(`Player search failed (${res.status}).`, res.status);
  const rows = (await res.json()) as Record<string, unknown>[];
  return rows.map(toPlayer).filter((p) => p.accountId > 0 && p.username);
}

/** Exact-username resolve for /messages?to=<username> deep links. */
export async function findGamePlayerByUsername(username: string): Promise<GamePlayer | null> {
  const wanted = username.trim().replace(/^@/, "").toLowerCase();
  if (!wanted) return null;
  const results = await searchGamePlayers(wanted);
  return results.find((p) => p.username.toLowerCase() === wanted) ?? null;
}
