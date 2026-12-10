/**
 * Flux Rec game-account bridge (v2). See FLUX_API_CONTRACT.md.
 * The static GitHub Pages build has no env vars, so the fallback URL is hard-coded.
 */

export const FLUXREC_API = (process.env.NEXT_PUBLIC_FLUXREC_API || "https://accounts.ripo-ripoteam.workers.dev").replace(/\/+$/, "");
export const FLUXREC_PHOTOS_API = "https://api.ripo-ripoteam.workers.dev";
export const FLUXREC_IMG = "https://img.ripo-ripoteam.workers.dev";

export type FluxRecAccount = {
  accountId: number;
  username: string;
  displayName: string;
  profileImage: string | null;
  createdAt: string;
  needsSetup: boolean;
};
export type FluxRecSession = {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  account: FluxRecAccount;
  firebase: { email: string; password: string };
  newAccount?: boolean;
};
export type Wallet = { tokens: number };
export type PlusState = { active: boolean; until: string | null };
export type ShopItem = {
  sku: string;
  kind: "plus" | "boost";
  name: string;
  description: string;
  priceTokens: number;
  regularPriceTokens: number;
  amount: number;
  badge: string | null;
  owned?: boolean;
};
export type Challenge = {
  id: string;
  source: "game" | "social";
  title: string;
  description: string;
  goal: number;
  progress: number;
  reward: number;
  claimed: boolean;
  claimable: boolean;
};
export type MeResponse = { account: FluxRecAccount; wallet: Wallet; plus: PlusState; boosts: { count: number }; level: number };
export type GameProfile = {
  accountId: number;
  username: string;
  displayName: string;
  profileImage: string | null;
  level: number;
  subscriberCount: number;
  plus: boolean;
  createdAt: string;
};
export type ActivityType = "post" | "photo_post" | "like" | "comment" | "follow" | "repost" | "game_photo_shared";
export type GamePhoto = {
  id: number | string;
  imageName: string;
  url: string;
  takenAt: string;
  visibility: "public" | "friends" | "private";
  roomId?: number | string | null;
  roomName?: string | null;
  cheerCount?: number;
  description?: string | null;
  photographerId?: number;
  username?: string;
};

export class FluxRecApiError extends Error {
  constructor(public code: string, message: string, public status = 0) {
    super(message);
    this.name = "FluxRecApiError";
  }
}

const SESSION_KEY = "fluxrec-session-v2";
const SESSION_EVENT = "fluxrec-session-change";
let refreshing: Promise<FluxRecSession | null> | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;

export function getStoredSession(): FluxRecSession | null {
  if (typeof window === "undefined") return null;
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || "null") as FluxRecSession | null;
    return s?.accessToken && s?.account ? s : null;
  } catch {
    return null;
  }
}

export function saveSession(session: FluxRecSession): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    /* storage full / private mode */
  }
  scheduleAutoRefresh(session);
  window.dispatchEvent(new CustomEvent(SESSION_EVENT));
}

export function clearSession(): void {
  if (typeof window === "undefined") return;
  if (refreshTimer) clearTimeout(refreshTimer);
  localStorage.removeItem(SESSION_KEY);
  window.dispatchEvent(new CustomEvent(SESSION_EVENT));
}

export function onSessionChange(cb: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const handler = () => cb();
  window.addEventListener(SESSION_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(SESSION_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

function scheduleAutoRefresh(session: FluxRecSession) {
  if (typeof window === "undefined") return;
  if (refreshTimer) clearTimeout(refreshTimer);
  const ms = new Date(session.expiresAt).getTime() - Date.now() - 5 * 60_000;
  if (!Number.isFinite(ms)) return;
  refreshTimer = setTimeout(() => void refreshSession().catch(() => undefined), Math.max(5_000, Math.min(ms, 2 ** 31 - 1)));
}

/** Start the auto-refresh timer for an existing stored session (call once on app load). */
export function startSessionKeeper(): void {
  const s = getStoredSession();
  if (s) scheduleAutoRefresh(s);
}

async function request<T>(base: string, path: string, init: { method?: string; body?: unknown; token?: string | null } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      method: init.method || (init.body !== undefined ? "POST" : "GET"),
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new FluxRecApiError("offline", "Can't reach Flux Rec right now. Check your connection and try again.");
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const d = (data || {}) as { error?: string; message?: string };
    throw new FluxRecApiError(d.error || `http_${res.status}`, d.message || friendlyCode(d.error, res.status), res.status);
  }
  return data as T;
}

function friendlyCode(code: string | undefined, status: number): string {
  switch (code) {
    case "invalid_credentials": return "Wrong Flux Rec username or password.";
    case "username_taken": return "That username is taken.";
    case "invalid_username": return "Usernames can use letters, numbers and _.";
    case "weak_password": return "Pick a stronger password.";
    case "rate_limited": return "Too many attempts. Wait a moment and try again.";
    case "insufficient_funds": return "Not enough Flux Tokens.";
    case "already_owned": return "You already have this.";
    default: return status >= 500 ? "Flux Rec is having trouble right now. Try again soon." : "Something went wrong.";
  }
}

export async function refreshSession(): Promise<FluxRecSession | null> {
  const current = getStoredSession();
  if (!current) return null;
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const next = await request<FluxRecSession>(FLUXREC_API, "/fluxsocial/v2/refresh", { body: { refreshToken: current.refreshToken } });
      // Keep the firebase credential if the refresh response omits it.
      const merged = { ...current, ...next, firebase: next.firebase || current.firebase };
      saveSession(merged);
      return merged;
    } catch (e) {
      if (e instanceof FluxRecApiError && (e.code === "invalid_refresh" || e.status === 401)) clearSession();
      throw e;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** Returns a valid access token (refreshing first when within 5 min of expiry), or null if no session. */
export async function getAccessToken(): Promise<string | null> {
  const s = getStoredSession();
  if (!s) return null;
  if (new Date(s.expiresAt).getTime() - Date.now() < 5 * 60_000) {
    const fresh = await refreshSession().catch(() => null);
    return fresh?.accessToken ?? null;
  }
  return s.accessToken;
}

async function authed<T>(path: string, init: { method?: string; body?: unknown } = {}, base = FLUXREC_API): Promise<T> {
  const token = await getAccessToken();
  if (!token) throw new FluxRecApiError("no_session", "Log in with your Flux Rec account first.", 401);
  return request<T>(base, path, { ...init, token });
}

export async function loginGame(username: string, password: string): Promise<FluxRecSession> {
  const s = await request<FluxRecSession>(FLUXREC_API, "/fluxsocial/v2/login", { body: { username: username.trim(), password } });
  saveSession(s);
  return s;
}

export async function registerGame(username: string, password: string, displayName?: string): Promise<FluxRecSession> {
  const s = await request<FluxRecSession>(FLUXREC_API, "/fluxsocial/v2/register", {
    body: { username: username.trim(), password, displayName: displayName?.trim() || undefined },
  });
  saveSession(s);
  return s;
}

export const getMe = () => authed<MeResponse>("/fluxsocial/v2/me");

export async function getGameProfile(username: string): Promise<GameProfile> {
  const token = await getAccessToken().catch(() => null);
  return request<GameProfile>(FLUXREC_API, `/fluxsocial/v2/profile/${encodeURIComponent(username)}`, { token });
}

export async function getShop(): Promise<{ items: ShopItem[]; saturdayDeal: boolean }> {
  const token = await getAccessToken().catch(() => null);
  return request(FLUXREC_API, "/fluxsocial/v2/shop", { token });
}

export const buyItem = (sku: string) =>
  authed<{ ok: true; wallet: Wallet; plus: PlusState; boosts: { count: number }; receipt: { sku: string; priceTokens: number; at: string } }>(
    "/fluxsocial/v2/shop/buy",
    { body: { sku } }
  );

export const getChallenges = () => authed<{ day: string; resetsAt: string; challenges: Challenge[] }>("/fluxsocial/v2/challenges");

export const claimChallenge = (id: string) =>
  authed<{ ok: true; reward: number; wallet: Wallet }>(`/fluxsocial/v2/challenges/${encodeURIComponent(id)}/claim`, { method: "POST", body: {} });

export const postActivity = (type: ActivityType, ref: string) =>
  authed<{ ok: true; earned: number; wallet: Wallet }>("/fluxsocial/v2/activity", { body: { type, ref } });

/** Fire-and-forget earn call. Only runs when a game session exists; toasts when tokens were earned. */
export function reportActivity(type: ActivityType, ref: string): void {
  if (typeof window === "undefined" || !getStoredSession() || !ref) return;
  void postActivity(type, ref)
    .then(async (r) => {
      if (r?.earned > 0) {
        const { toast } = await import("sonner");
        toast.success(`+${r.earned} Flux Tokens`);
      }
    })
    .catch(() => undefined);
}

// ---- Photos (api worker) ----

export async function getPlayerPhotos(accountId: number, take = 100): Promise<GamePhoto[]> {
  const token = await getAccessToken().catch(() => null);
  const r = await request<{ photos: GamePhoto[] }>(FLUXREC_PHOTOS_API, `/api/social/v1/photos/player/${accountId}?take=${take}`, { token });
  return (r?.photos || []).map(withUrl);
}

export async function setPhotoVisibility(imageId: string | number, visibility: GamePhoto["visibility"]): Promise<void> {
  await authed(`/api/social/v1/photos/${encodeURIComponent(String(imageId))}`, { method: "PATCH", body: { visibility } }, FLUXREC_PHOTOS_API);
}

export async function getPhotoFeed(take = 50): Promise<GamePhoto[]> {
  const r = await request<{ photos: GamePhoto[] }>(FLUXREC_PHOTOS_API, `/api/social/v1/photos/feed?take=${take}`);
  return (r?.photos || []).map(withUrl);
}

function withUrl(p: GamePhoto): GamePhoto {
  return { ...p, url: p.url || `${FLUXREC_IMG}/${p.imageName}` };
}

/** Parses "Sun 2026-12-06 2:08 PM CET (UTC+01:00)" into a Date (falls back to Date.parse). */
export function parseTakenAt(value: string): Date | null {
  const m = /(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})\s*(AM|PM)?/i.exec(value || "");
  if (!m) {
    const t = Date.parse(value);
    return Number.isFinite(t) ? new Date(t) : null;
  }
  let h = Number(m[4]);
  const ap = (m[6] || "").toUpperCase();
  if (ap === "PM" && h < 12) h += 12;
  if (ap === "AM" && h === 12) h = 0;
  const off = /UTC([+-])(\d{2}):(\d{2})/.exec(value);
  const offMin = off ? (off[1] === "-" ? -1 : 1) * (Number(off[2]) * 60 + Number(off[3])) : 0;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), h, Number(m[5])) - offMin * 60_000);
}
