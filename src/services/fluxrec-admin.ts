import { FLUX_TOKEN_STORAGE_KEY } from "@/services/fluxrec-pairing";
import {
  cloudflareKnownDown,
  getCmoApiBase,
  isBackendUnavailableStatus,
  isFallbackTriggerStatus,
  isCmoReadPath,
  markBackendDegraded,
  markBackendHealthy,
  markCloudflareDown,
  markCloudflareUp,
  markCmoOk,
  readReadCache,
  tokenCacheTag,
  writeReadCache,
} from "@/services/flux-fallback";

/**
 * Flux Rec game admin client (new accounts, player search/detail, bans,
 * tokens, reports, loading screens, announcements, troll, mod queue).
 *
 * Cloudflare (api worker) is the source of truth and is tried first —
 * admin is owner-only, low volume, and several actions move tokens/bans,
 * so it does not go CMO-first like the social reads. When Cloudflare is
 * capped/unreachable (429 quota, 5xx, network, timeout) the SAME request
 * — same path, same website session token, same body — goes to the CMO
 * backup server, which holds the replicated accounts. Before this, every
 * admin page was hard-wired to the Cloudflare worker and died outright
 * whenever Cloudflare was off, while the rest of Flux Social kept
 * working from CMO. GETs also keep a last-good copy so the pages still
 * render (labelled degraded) if both backends are unreachable.
 *
 * Admin writes are never queued/replayed locally: a ban or token grant
 * either lands on Cloudflare or CMO live, or fails visibly. Cloud-play
 * is excluded from the CMO fallback — it drives a session on the owner's
 * PC through Cloudflare and must never start twice.
 */
const API_BASE = "https://api.ripo-ripoteam.workers.dev";

/**
 * 25s for normal admin calls, 90s for image uploads. The old flat 8s
 * aborted on phones (slow radio, parallel admin calls, loading-screen
 * image upload) and Safari surfaced it raw as "Fetch is aborted" on
 * every button while both backends were actually answering.
 */
function adminTimeoutSignal(upload = false): AbortSignal | undefined {
  try {
    return typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
      ? AbortSignal.timeout(upload ? 90000 : 25000)
      : undefined;
  } catch {
    return undefined;
  }
}

function mayUseCmoFallback(path: string, method: string): boolean {
  if (path.startsWith("/api/admin/v1/cloud-play/")) return false;
  if (method === "GET") return isCmoReadPath(path);
  // Writes only ever reach CMO after Cloudflare proved unavailable, and
  // only for the admin/mod surfaces (never economy/social writes).
  return (
    path.startsWith("/api/admin/v1/") || path.startsWith("/api/mod/v1/")
  );
}

async function adminFetch(path: string, init: RequestInit): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  const doFetch = (base: string, t: string | null) =>
    fetch(`${base}${path}`, {
      ...init,
      headers: {
        ...(init.headers as Record<string, string> | undefined),
        ...(t ? { Authorization: `Bearer ${t}` } : {}),
      },
      signal: adminTimeoutSignal(init.body instanceof FormData),
    });
  const tryCmo = async (t: string | null): Promise<Response | null> => {
    if (!mayUseCmoFallback(path, method)) return null;
    // GETs get one retry on a transient network throw: a single dropped
    // CMO request during a Cloudflare quota cap used to surface as
    // "Admin backend unreachable — both failed" over a page that was
    // already showing live backup data (2026-12-29 screenshot).
    const attempts = method === "GET" ? 2 : 1;
    for (let attempt = 0; attempt < attempts; attempt++) {
      try {
        const res = await doFetch(getCmoApiBase(), t);
        if (res.ok) {
          // Live backup data: clear any stale popup, never raise one.
          markCmoOk();
          markBackendHealthy();
          return res;
        }
        // CMO answered but cannot serve this (route/auth not there yet):
        // fall through so the caller surfaces the Cloudflare failure, not
        // a confusing backup-server error.
        return null;
      } catch {
        if (attempt + 1 < attempts) {
          await new Promise((resolve) => setTimeout(resolve, 600));
        }
      }
    }
    return null;
  };

  let token = window.localStorage.getItem(FLUX_TOKEN_STORAGE_KEY);
  // Cloudflare already proved capped/down in this browser: allowlisted
  // admin GETs go straight to the CMO backup (silent, live data) instead
  // of re-hitting the 429 on every 30s refresh. Writes keep the
  // Cloudflare-first order below.
  if (method === "GET" && mayUseCmoFallback(path, method) && cloudflareKnownDown()) {
    const cmo = await tryCmo(token);
    if (cmo) return cmo;
    // CMO missed: fall through and probe Cloudflare in case it recovered.
  }
  let res: Response;
  try {
    res = await doFetch(API_BASE, token);
  } catch {
    markCloudflareDown();
    const cmo = await tryCmo(token);
    if (cmo) return cmo;
    markBackendDegraded();
    throw new Error(
      "Connection timed out — Cloudflare and the backup server both took too long. Check your connection and try again."
    );
  }
  if (res.status === 401) {
    // One website session per account: signing in on another device/browser
    // rotates it and this tab's token dies silently. Re-issue from the
    // Firebase sign-in and retry once instead of failing every admin action.
    try {
      const { ensureFluxConnection } = await import("@/services/fluxrec-pairing");
      await ensureFluxConnection();
      const fresh = window.localStorage.getItem(FLUX_TOKEN_STORAGE_KEY);
      if (fresh && fresh !== token) {
        token = fresh;
        res = await doFetch(API_BASE, fresh);
      }
    } catch { /* fall through to the 401 below */ }
  }
  // 403/404/408/401-after-reissue are Cloudflare-down shapes too (see
  // isFallbackTriggerStatus): try CMO before failing the page. A CMO
  // miss returns the original Cloudflare response unchanged.
  if (isFallbackTriggerStatus(res.status)) {
    if (isBackendUnavailableStatus(res.status)) markCloudflareDown();
    const cmo = await tryCmo(token);
    if (cmo) return cmo;
    if (isBackendUnavailableStatus(res.status)) markBackendDegraded();
    return res;
  }
  if (res.ok) {
    markCloudflareUp();
    markBackendHealthy();
  }
  return res;
}

/** Last-good GET copy, keyed by path + session (never the raw token). */
function adminCacheKey(path: string): string {
  const token = window.localStorage.getItem(FLUX_TOKEN_STORAGE_KEY) || "";
  return `admin:${tokenCacheTag(token)}:${path}`;
}
const ADMIN_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
// Live presence must never come from the 24h last-good cache: a cached
// players/online copy shows people online long after they left (and hides
// people who joined). Fail visibly instead of showing stale presence.
const isPresencePath = (path: string) => path.split(/[?#]/)[0] === "/api/admin/v1/players/online";

async function adminCall<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  const isGet = !body;
  let res: Response;
  try {
    res = await adminFetch(path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    if (isGet && !isPresencePath(path)) {
      const cached = readReadCache<T>(adminCacheKey(path), ADMIN_CACHE_MAX_AGE_MS);
      if (cached !== null) {
        markBackendDegraded();
        return cached;
      }
    }
    throw new Error(
      "Admin backend unreachable — Cloudflare and the backup server both failed to answer. Try again in a bit."
    );
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    if (isGet && !isPresencePath(path) && isFallbackTriggerStatus(res.status)) {
      const cached = readReadCache<T>(adminCacheKey(path), ADMIN_CACHE_MAX_AGE_MS);
      if (cached !== null) {
        markBackendDegraded();
        return cached;
      }
    }
    throw new Error(
      res.status === 401
        ? "Admin session expired — sign out and back in, then try again"
        : isBackendUnavailableStatus(res.status)
          ? "Admin backend is busy/down (Cloudflare quota) and the backup server could not serve this yet — try again in a bit."
          : data.error || `Admin request failed (${res.status})`
    );
  }
  if (isGet && !isPresencePath(path)) writeReadCache(adminCacheKey(path), data);
  return data;
}

export interface NewGameAccount {
  accountId: number;
  username: string;
  displayName: string;
  profileImage: string;
  createdAt: string | null;
  lastLoginTime: string | null;
  online: boolean;
  level: number;
  xp: number;
  websiteLinked: boolean;
  source: "website" | "game";
  isDeveloper: boolean;
  isModerator: boolean;
  /** Admin-granted verification badge (blue check) on the game account. */
  isVerified: boolean;
  /** Device/platform recorded at signup; null for accounts made before tracking. */
  signupDevice: string | null;
  signupPlatform: string | null;
  /** Most recent device/platform seen at login/presence, when recorded. */
  lastDevice: string | null;
  lastPlatform: string | null;
  /** Device/platform they are playing on right now; null when offline. */
  currentDevice: string | null;
  currentPlatform: string | null;
  /** Room the player is in right now; null when offline or in lobby/dorm. */
  currentRoom: { roomId: number; name: string } | null;
}

export const listNewGameAccounts = (limit = 25, offset = 0, q = "", onlineOnly = false) =>
  adminCall<{ total: number; limit: number; offset: number; onlineCount?: number; accounts: NewGameAccount[] }>(
    `/api/admin/v1/players/new?limit=${limit}&offset=${offset}${q ? `&q=${encodeURIComponent(q)}` : ""}${onlineOnly ? "&online=1" : ""}`
  );

export interface OnlinePlayer {
  username: string;
  accountId: number;
  room: string | null;
  roomId: number | null;
  // deviceFields() from players/online — was device/platform, which
  // the API never sends, so online rows always showed no device.
  signupDevice?: string | null;
  signupPlatform?: string | null;
  lastDevice?: string | null;
  lastPlatform?: string | null;
  currentDevice?: string | null;
  currentPlatform?: string | null;
  isVerified?: boolean;
}

export interface GamePlayer {
  accountId: number;
  username: string;
  displayName?: string;
  profileImage?: string;
  isDeveloper?: boolean;
  isModerator?: boolean;
  isVerified?: boolean;
  hasPlus?: boolean;
  plusSince?: string | null;
  plusUntil?: string | null;
}

export const searchGamePlayers = (q: string) =>
  adminCall<{ players: GamePlayer[] }>(`/api/admin/v1/players/search?q=${encodeURIComponent(q)}`);

export const grantGameTokens = (username: string, amount: number) =>
  adminCall("/api/admin/v1/tokens/grant", { username, amount });

export interface GiftEveryoneResult {
  success: true;
  dryRun: boolean;
  duplicate: boolean;
  kind: "tokens" | "plus";
  accounts: number;
  amount: number | null;
  durationDays: number | null;
  expiresAt: string | null;
  totalTokens: number | null;
  alreadyPlus: number | null;
  idempotencyKey: string | null;
  actor: string;
  createdAt: string;
  note: string;
}

export interface GiftEveryoneBatch {
  idempotencyKey: string;
  kind: "tokens" | "plus";
  amount: number | null;
  durationDays: number | null;
  accounts: number;
  actor: string;
  createdAt: string;
}

/**
 * Gift tokens or Flux Rec+ to EVERY account. Always preview first
 * (dryRun counts and writes nothing); a real run needs the typed confirm
 * phrase plus a fresh idempotency key, so a double tap or retry can never
 * grant twice — the backend returns the stored batch instead.
 */
export const giftEveryone = (input: {
  kind: "tokens" | "plus";
  amount?: number;
  durationMonths?: number;
  durationDays?: number;
  /** Exact expiry date YYYY-MM-DD (Plus through end of that day UTC). */
  expiryDate?: string;
  dryRun: boolean;
  confirm?: string;
  idempotencyKey?: string;
}) =>
  adminCall<GiftEveryoneResult>("/api/admin/v1/gift/everyone", {
    kind: input.kind,
    ...(input.kind === "tokens" ? { amount: input.amount } : {}),
    ...(input.kind === "plus" && input.durationMonths !== undefined
      ? { duration_months: input.durationMonths }
      : {}),
    ...(input.kind === "plus" && input.durationDays !== undefined
      ? { duration_days: input.durationDays }
      : {}),
    ...(input.kind === "plus" && input.expiryDate
      ? { expiry_date: input.expiryDate }
      : {}),
    dry_run: input.dryRun,
    ...(input.confirm ? { confirm: input.confirm } : {}),
    ...(input.idempotencyKey ? { idempotency_key: input.idempotencyKey } : {}),
  });

export const listGiftEveryoneHistory = () =>
  adminCall<{ success: true; batches: GiftEveryoneBatch[] }>(
    "/api/admin/v1/gift/everyone/history"
  );

export const grantRoomBoosts = (username: string, count: number) =>
  adminCall("/api/admin/v1/boosts/grant", { username, count });

export interface SetGamePlusResult {
  success: true;
  username: string;
  accountId: number;
  hasPlus: boolean;
  plusSince: string | null;
  plusUntil: string | null;
  note: string;
}

/**
 * Set one player's Flux Rec+ by exact expiry date (YYYY-MM-DD, through the
 * end of that day UTC), by days/months (extends an active membership, never
 * shortens; 0 months = forever), or remove it. Applies instantly in-game.
 */
export const setGamePlus = (
  username: string,
  input:
    | { expiryDate: string }
    | { durationDays: number }
    | { durationMonths: number }
    | { remove: true }
) =>
  adminCall<SetGamePlusResult>("/api/admin/v1/membership/set", {
    username,
    ...("expiryDate" in input ? { expiry_date: input.expiryDate } : {}),
    ...("durationDays" in input ? { duration_days: input.durationDays } : {}),
    ...("durationMonths" in input ? { duration_months: input.durationMonths } : {}),
    ...("remove" in input ? { remove: true } : {}),
  });

export interface PlayerLevel {
  success: true;
  username: string;
  accountId: number;
  level: number;
  xp: number;
  maxLevel: number;
}

export interface SetPlayerLevelResult {
  success: true;
  username: string;
  accountId: number;
  previousLevel: number;
  previousXp: number;
  level: number;
  xp: number;
}

export interface LevelSetAuditEntry {
  username: string;
  accountId: number;
  previousLevel: number;
  level: number;
  actor: string;
  createdAt: string;
}

/** Current stored level/XP-in-level for the Levels control. */
export const getPlayerLevel = (username: string) =>
  adminCall<PlayerLevel>(
    `/api/admin/v1/progression?username=${encodeURIComponent(username)}`
  );

/**
 * Set a player's level, 1–50. The backend stores level + XP-in-level, so
 * this lands them exactly on that level's threshold (XP resets to 0) and
 * pushes the update to their client live. Audited server-side.
 */
export const setPlayerLevel = (username: string, level: number) =>
  adminCall<SetPlayerLevelResult>("/api/admin/v1/progression/set", {
    username,
    level,
  });

export const listLevelSetHistory = () =>
  adminCall<{ success: true; sets: LevelSetAuditEntry[] }>(
    "/api/admin/v1/progression/history"
  );

/** durationMinutes: 0 = permanent. Online players are kicked to their dorm
 *  and shown the native ban message with the reason. */
export const banGamePlayer = (
  username: string,
  reason: string,
  durationMinutes: number,
  voiceBan = false
) =>
  adminCall("/api/admin/v1/bans/create", {
    username,
    reason,
    duration_minutes: durationMinutes,
    voice_ban: voiceBan,
  });

export const liftGameBan = (username: string) =>
  adminCall("/api/admin/v1/bans/lift", { username });

export const listGameBans = () => adminCall<{ bans: unknown[] }>("/api/admin/v1/bans/list");

export const listOnlinePlayers = () =>
  adminCall<{ count: number; players: OnlinePlayer[] }>("/api/admin/v1/players/online");

export interface LoadingScreen {
  id: string;
  title: string;
  description: string;
  imageName: string;
  imageUrl: string;
  active: boolean;
  createdAt: string;
  /** ISO instant the screen stops rotating; null = permanent. */
  expiresAt: string | null;
  expired: boolean;
  remainingMs: number | null;
}

export type LoadingScreenDuration = "1h" | "1d" | "7d" | "30d" | "permanent" | "custom";

export const listLoadingScreens = () =>
  adminCall<{ screens: LoadingScreen[] }>("/api/admin/v1/loading-screens/list");

export async function publishLoadingScreen(
  title: string,
  description: string,
  image: File,
  duration: LoadingScreenDuration = "permanent",
  custom?: { months: number; days: number }
) {
  const form = new FormData();
  form.set("title", title);
  form.set("description", description);
  form.set("image", image);
  form.set("duration", duration);
  if (duration === "custom") {
    form.set("custom_months", String(custom?.months ?? 0));
    form.set("custom_days", String(custom?.days ?? 0));
  }
  const res = await adminFetch("/api/admin/v1/loading-screens/create", {
    method: "POST",
    body: form,
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error || `Publish failed (${res.status})`);
  return data;
}

export const deleteLoadingScreen = (id: string) =>
  adminCall("/api/admin/v1/loading-screens/delete", { id });

export const toggleLoadingScreen = (id: string, active: boolean) =>
  adminCall("/api/admin/v1/loading-screens/toggle", { id, active });

export interface BanAppeal {
  id: number;
  username: string;
  code: string | null;
  message: string;
  created_at: string;
}

export const listBanAppeals = () =>
  adminCall<{ appeals: BanAppeal[] }>("/api/admin/v1/ban-appeals/list");

export interface OfficialAnnouncement {
  announcementId: number;
  title: string;
  body: string;
  imageName: string;
  imageUrl: string;
  createdAt: string;
  /** null/absent = everybody; otherwise only these account ids. */
  targetAccountIds?: number[] | null;
}

export const listAnnouncements = () =>
  adminCall<{ announcements: OfficialAnnouncement[] }>("/api/admin/v1/announcements/list");

/**
 * Image optional. Pushes instantly: broadcast to everybody, or per-player
 * (queued if offline) when targetAccountIds is non-empty.
 */
export async function publishAnnouncement(
  title: string,
  body: string,
  image?: File | null,
  targetAccountIds?: number[]
) {
  const form = new FormData();
  form.set("title", title);
  form.set("body", body);
  if (image) form.set("image", image);
  if (targetAccountIds && targetAccountIds.length > 0)
    form.set("targetAccountIds", JSON.stringify(targetAccountIds));
  const res = await adminFetch("/api/admin/v1/announcements/create", {
    method: "POST",
    body: form,
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; delivered?: number };
  if (!res.ok) throw new Error(data.error || `Publish failed (${res.status})`);
  return data;
}

export const deleteAnnouncement = (id: number) =>
  adminCall("/api/admin/v1/announcements/delete", { id });

export interface GameReport {
  id: number;
  kind: string;
  targetId: string | number | null;
  category: number;
  details: string | null;
  reporterId: number;
  reporterUsername: string;
  reportedId: number;
  reportedUsername: string;
  roomId: number | null;
  banned: boolean;
  resolvedAt: string | null;
  createdAt: string;
}

export const listGameReports = (kind?: string) =>
  adminCall<{ reports: GameReport[] }>(
    `/api/admin/v1/reports/list${kind ? `?kind=${encodeURIComponent(kind)}` : ""}`
  );

export const resolveGameReport = (id: number) =>
  adminCall("/api/admin/v1/reports/resolve", { id });

export const setPlayerRank = (username: string, rank: "volunteer_mod" | "community_mod" | "developer" | "none") =>
  adminCall("/api/admin/v1/ranks/set", { username, rank });

export interface SetPlayerVerifiedResult {
  ok?: boolean;
  username?: string;
  accountId?: number;
  isVerified?: boolean;
}

/**
 * Add/remove the admin verification badge on a Flux Rec game account.
 * Sends username + accountId and both isVerified/verified spellings so
 * Cloudflare and the CMO backup accept the same body (same convention
 * as ranks/set and membership/set).
 */
export const setPlayerVerified = (username: string, isVerified: boolean, accountId?: number) =>
  adminCall<SetPlayerVerifiedResult>("/api/admin/v1/verified/set", {
    username,
    ...(accountId !== undefined ? { accountId } : {}),
    isVerified,
    verified: isVerified,
  });

export interface BanProposal {
  id: number; proposer_id: number; target_username: string; reason: string;
  duration_minutes: number; voice_ban: number; status: string; created_at: string;
}
export const listBanProposals = () =>
  adminCall<{ proposals: BanProposal[] }>("/api/admin/v1/ban-proposals/list");
export const reviewBanProposal = (id: number, decision: "confirm" | "decline") =>
  adminCall("/api/admin/v1/ban-proposals/review", { id, decision });

export const modMe = () => adminCall<{ username: string; isVolunteerModerator: boolean }>("/api/mod/v1/me");
export const listModReports = () => adminCall<{ reports: Record<string, unknown>[] }>("/api/mod/v1/reports/list");
export const proposeBan = (username: string, reason: string, durationMinutes: number, voiceBan = false) =>
  adminCall("/api/mod/v1/ban-proposals/create", { username, reason, duration_minutes: durationMinutes, voice_ban: voiceBan });

export type TrollAction =
  | "jumpscare"
  | "warn"
  | "kick_dorm"
  | "mute"
  | "unmute"
  | "logout"
  | "refresh"
  | "gift_bomb"
  | "fly_on" | "fly_off" | "makerpen_on" | "makerpen_off" | "freeze" | "unfreeze" | "screenshot";

/** Owner-only troll actions (server re-checks owner username). */
export const trollAction = (username: string, action: TrollAction, message?: string) =>
  adminCall<{ detail: string; online: boolean }>("/api/admin/v1/troll/action", {
    username,
    action,
    message: message ?? "",
  });

export interface SpectatePreview {
  username: string;
  accountId: number;
  online: boolean;
  room: { roomId: number; name: string; imageName: string | null } | null;
  photos: Array<{ id: number | null; imageUrl: string; roomId: number | null; createdAt: string | null }>;
  note: string;
}

export const spectatePlayer = (username: string) =>
  adminCall<SpectatePreview>(`/api/admin/v1/troll/spectate?username=${encodeURIComponent(username)}`);

export interface PlayerDetail {
  player: {
    accountId: number; username: string; displayName: string; profileImage: string;
    bannerImage: string; bio: string | null; createdAt: string | null;
    lastLoginTime: string | null; online: boolean; everPlayed: boolean;
    websiteLinked: boolean;
    source: "website" | "game"; isDeveloper: boolean; isModerator: boolean;
    isVerified: boolean;
    hasPlus: boolean; plusSince: string | null; plusUntil: string | null;
    level: number; xp: number;
    signupDevice: string | null; signupPlatform: string | null;
    lastDevice: string | null; lastPlatform: string | null;
    currentDevice: string | null; currentPlatform: string | null;
    currentRoom: { roomId: number; name: string; imageName: string | null } | null;
  };
  rooms: Array<{ roomId: number | null; name: string; imageName: string | null; description: string | null; visits: number; accessibility: number | null }>;
  roomCount: number;
  photos: Array<{ id: number | null; imageUrl: string; roomId: number | null; createdAt: string | null }>;
  photoCount: number;
  friends: Array<{ accountId: number; username: string; displayName: string; profileImage: string; isVerified?: boolean }>;
  friendCount: number;
}

export const getPlayerDetail = (accountId: number) =>
  adminCall<PlayerDetail>(`/api/admin/v1/players/detail?accountId=${accountId}`);

// --- Play Flux Rec on cloud (owner-only remote session on Ripoyt's PC) ---
export interface CloudPlayStatus {
  status: "idle" | "starting" | "ready" | "ended" | "failed" | "expired";
  sessionId?: string;
  tunnelUrl?: string | null;
  vncPassword?: string | null;
  createdAt?: number;
  expiresAt?: number;
  reused?: boolean;
}
export const startCloudPlay = () =>
  adminCall<CloudPlayStatus>("/api/admin/v1/cloud-play/start", {});
export const getCloudPlayStatus = () =>
  adminCall<CloudPlayStatus>("/api/admin/v1/cloud-play/status");
export const stopCloudPlay = () =>
  adminCall<{ status: string }>("/api/admin/v1/cloud-play/stop", {});

// --- Store discounts (operator percent-off for the game store) ---
export type StoreDiscountScope = "all" | "category" | "items";

export interface StoreDiscount {
  percent: number;
  scope: StoreDiscountScope;
  category: string | null;
  itemIds: number[];
  startsAt: string | null;
  endsAt: string | null;
  updatedAt: string;
  updatedBy: string;
}

export interface StoreDiscountAuditEntry {
  id: number;
  action: "set" | "clear";
  percent: number;
  scope: StoreDiscountScope;
  category: string | null;
  itemIds: number[];
  startsAt: string | null;
  endsAt: string | null;
  actor: string;
  createdAt: string;
}

export interface StoreDiscountPreview {
  affectedCount: number | null;
  totalItems: number | null;
  examples: Array<{ id: number; name: string; currentPrice: number | null }>;
}

export interface StoreDiscountInput {
  percent: number;
  scope: StoreDiscountScope;
  category?: string;
  itemIds?: number[];
  startsAt?: string | null;
  endsAt?: string | null;
}

export const getStoreDiscount = () =>
  adminCall<{
    discount: StoreDiscount | null;
    active: boolean;
    categories: string[];
    audit: StoreDiscountAuditEntry[];
  }>("/api/admin/v1/store-discount");

export const previewStoreDiscount = (input: StoreDiscountInput) =>
  adminCall<StoreDiscountPreview>("/api/admin/v1/store-discount/preview", { ...input });

export const setStoreDiscount = (input: StoreDiscountInput) =>
  adminCall<{ discount: StoreDiscount; active: boolean } & StoreDiscountPreview>(
    "/api/admin/v1/store-discount/set",
    { ...input }
  );

export const clearStoreDiscount = () =>
  adminCall<{ cleared: boolean; discount: null; active: false }>(
    "/api/admin/v1/store-discount/clear",
    {}
  );
