/**
 * Flux Rec backend fallback — Cloudflare stays the source of truth.
 *
 * When the Cloudflare Workers quota is exhausted (HTTP 429, error 1027) or a
 * worker returns 5xx / is unreachable, Flux Social itself still works: posts,
 * feed and chat live in Firestore, not Cloudflare. What breaks is only the
 * game-linked data (rooms, photos, stats, shop, linked profile). This module
 * keeps that data visible and honest during an outage:
 *
 *  1. Read cache — last good GET responses are kept in localStorage and
 *     served stale (labelled via the degraded banner) instead of empty
 *     lists / nulls that look like "your rooms are gone".
 *  2. Degraded flag — one shared signal so the UI can say "showing saved
 *     data" instead of silently pretending everything is live.
 *  3. Outbox — safe, idempotent writes only (privacy toggles, photo
 *     visibility) are queued locally and replayed to Cloudflare when it
 *     recovers. Money/account writes (purchases, signup, link, exchange,
 *     unlink) are NEVER queued: they must succeed live or fail visibly.
 *     No session token is stored in the outbox; the current token is
 *     supplied at replay time.
 *  4. CMO backup reads — since the 2026-12-24 seed import CMO holds the
 *     production accounts (210) and replication has applied events since,
 *     so a strict allowlist of game-data reads (public rooms/creators/
 *     profile/photos/stats, plus the signed-in rooms/photos/me/status/
 *     privacy/presence GETs) is CMO-first, then Cloudflare, then cache.
 *     The gate is CMO /health `ok && dbWritable` only: the replication
 *     relay can report upstream_error while Cloudflare D1 is capped, and
 *     that must not block reads CMO can already serve from seeded data.
 *     CMO never receives writes from this client; economy reads/writes
 *     (tokens, shop, purchases) stay Cloudflare-only. When CMO serves a
 *     read the degraded flag is marked with source "cmo" so the banner
 *     can say the backup server is serving; only a healthy Cloudflare
 *     response clears it.
 */

const CACHE_PREFIX = "fluxrec.cache.v1:";
const OUTBOX_KEY = "fluxrec.outbox.v1";
const DEGRADED_KEY = "fluxrec.degraded.v1";
const CMO_HEALTH_KEY = "fluxrec.cmo-health.v1";
const CMO_OK_KEY = "fluxrec.cmo-ok.v1";
const CF_DOWN_KEY = "fluxrec.cf-down-until.v1";

/** Cloudflare proved unavailable (429 quota / 5xx / network): remember it
 *  so allowlisted reads go CMO-first instead of burning a doomed
 *  Cloudflare request (and a possible error toast) on every refresh. */
export function markCloudflareDown(backoffMs = 300_000): void {
  try {
    storage()?.setItem(CF_DOWN_KEY, String(Date.now() + backoffMs));
  } catch { /* ignore */ }
}

export function cloudflareKnownDown(): boolean {
  try {
    return Number(storage()?.getItem(CF_DOWN_KEY) || 0) > Date.now();
  } catch {
    return false;
  }
}

export function markCloudflareUp(): void {
  try {
    storage()?.removeItem(CF_DOWN_KEY);
  } catch { /* ignore */ }
}

/** CMO just served live data: record it so parallel secondary failures
 *  cannot re-raise the busy popup over backup-served pages. */
export function markCmoOk(): void {
  try {
    storage()?.setItem(CMO_OK_KEY, String(Date.now()));
  } catch { /* ignore */ }
}

export function cmoServedRecently(withinMs = 120_000): boolean {
  try {
    const at = Number(storage()?.getItem(CMO_OK_KEY) || 0);
    return at > 0 && Date.now() - at < withinMs;
  } catch {
    return false;
  }
}

export const FLUX_DEGRADED_EVENT = "fluxrec:degraded-changed";

/** CMO vm-server base. Read-replica candidate only; see gate below. */
export function getCmoApiBase(): string {
  const raw =
    typeof process !== "undefined"
      ? process.env?.NEXT_PUBLIC_FLUXREC_CMO_API?.trim()
      : "";
  return (raw || "https://vm-server.madebycmo.com").replace(/\/+$/, "");
}

/** 429 (incl. Cloudflare quota error 1027) and 5xx mean "backend busy/down",
 *  as opposed to 4xx which is a real answer about the request. */
export function isBackendUnavailableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/**
 * Statuses that must trigger the CMO fallback even though they are 4xx.
 * Cloudflare "down" in practice is often not a clean 5xx: the quota cap
 * and bot/WAF layer answer 403 ("Your request was blocked" — proven live
 * on api.recflare.net 2026-12-26), a missing/dead worker route answers
 * 404, and a hung edge answers 408. The old 429/5xx-only check returned
 * those straight to the page, so admin / New Accounts / player search
 * died while CMO was healthy. Safe because fallback only runs for
 * allowlisted reads / admin surfaces, and if CMO also fails the original
 * Cloudflare response is surfaced unchanged. NOT used for the outbox:
 * a queued write replayed into a 403/404 is dropped there as before.
 */
export function isFallbackTriggerStatus(status: number): boolean {
  return (
    isBackendUnavailableStatus(status) ||
    status === 401 ||
    status === 403 ||
    status === 404 ||
    status === 408
  );
}

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

function notify(): void {
  try {
    if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
      window.dispatchEvent(new Event(FLUX_DEGRADED_EVENT));
    }
  } catch {
    /* listeners are best-effort */
  }
}

/** Non-reversible short hash so authed cache keys never embed the token. */
export function tokenCacheTag(token: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

// ---- read cache -------------------------------------------------------------

interface CacheEntry<T> {
  at: number;
  data: T;
}

export function writeReadCache<T>(key: string, data: T): void {
  const store = storage();
  if (!store || data === null || data === undefined) return;
  try {
    store.setItem(CACHE_PREFIX + key, JSON.stringify({ at: Date.now(), data }));
  } catch {
    /* quota full: cache is best-effort, never break the live path */
  }
}

/** Cached value if present and younger than maxAgeMs, else null. */
export function readReadCache<T>(key: string, maxAgeMs: number): T | null {
  const store = storage();
  if (!store) return null;
  try {
    const parsed = JSON.parse(store.getItem(CACHE_PREFIX + key) || "null") as
      | CacheEntry<T>
      | null;
    if (!parsed || typeof parsed.at !== "number") return null;
    if (Date.now() - parsed.at > maxAgeMs) return null;
    return parsed.data ?? null;
  } catch {
    return null;
  }
}

/** Drop every fallback cache + queued write (sign-out / unlink). */
export function clearFluxFallbackState(): void {
  const store = storage();
  if (!store) return;
  try {
    const doomed: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) doomed.push(k);
    }
    doomed.forEach((k) => store.removeItem(k));
    store.removeItem(OUTBOX_KEY);
    store.removeItem(DEGRADED_KEY);
  } catch {
    /* ignore */
  }
  notify();
}

// ---- degraded flag ----------------------------------------------------------

/** Where the game data on screen is coming from while degraded. */
export type DegradedSource = "cache" | "cmo";

export interface DegradedState {
  degraded: boolean;
  /** Epoch ms until which we consider the backend degraded without probing. */
  until: number;
  queuedWrites: number;
  /**
   * "cmo" when the backup server served the latest read, "cache" when the
   * last saved copy is showing, null when not degraded.
   */
  source?: DegradedSource | null;
}

interface StoredDegraded {
  until: number;
  source: DegradedSource;
}

function readStoredDegraded(): StoredDegraded | null {
  const store = storage();
  try {
    const raw = store?.getItem(DEGRADED_KEY);
    if (!raw) return null;
    // Legacy format was the bare `until` epoch; treat it as cache-served.
    const legacyUntil = Number(raw);
    if (Number.isFinite(legacyUntil) && legacyUntil > 0) {
      return { until: legacyUntil, source: "cache" };
    }
    const parsed = JSON.parse(raw) as Partial<StoredDegraded> | null;
    if (!parsed || typeof parsed.until !== "number") return null;
    return {
      until: parsed.until,
      source: parsed.source === "cmo" ? "cmo" : "cache",
    };
  } catch {
    return null;
  }
}

export function markBackendDegraded(
  backoffMs = 120_000,
  source: DegradedSource = "cache"
): void {
  const store = storage();
  if (!store) return;
  // Silent backup: if CMO served a read in the last 2 minutes, a parallel
  // Cloudflare-only secondary read (tokens/shop) falling back to cache
  // must not re-raise the busy popup over live backup data (2026-12-29:
  // CF 429 quota, CMO serving rooms/profile, popup still showed).
  if (source === "cache") {
    try {
      const cmoOkAt = Number(store.getItem(CMO_OK_KEY) || 0);
      if (cmoOkAt > 0 && Date.now() - cmoOkAt < 120_000) return;
    } catch { /* fall through */ }
  }
  try {
    const until = Date.now() + backoffMs;
    const prev = readStoredDegraded();
    // A backup-server read stays labelled as such until Cloudflare answers
    // healthy or the window lapses; a later cache mark (e.g. a failed
    // Cloudflare probe in the same outage) must not relabel it.
    const nextSource: DegradedSource =
      source === "cmo" || (prev && prev.until > Date.now() && prev.source === "cmo")
        ? "cmo"
        : "cache";
    const nextUntil = Math.max(until, prev?.until ?? 0);
    if (!prev || nextUntil !== prev.until || nextSource !== prev.source) {
      store.setItem(
        DEGRADED_KEY,
        JSON.stringify({ until: nextUntil, source: nextSource })
      );
    }
  } catch {
    /* ignore */
  }
  notify();
}

/** CMO just served a read: degraded, with the backup server as the source. */
export function markCmoServing(backoffMs = 120_000): void {
  markBackendDegraded(backoffMs, "cmo");
}

export function markBackendHealthy(): void {
  const store = storage();
  if (!store) return;
  try {
    if (store.getItem(DEGRADED_KEY)) {
      store.removeItem(DEGRADED_KEY);
      notify();
    }
  } catch {
    /* ignore */
  }
}

export function getDegradedState(): DegradedState {
  const stored = readStoredDegraded();
  const until = stored?.until ?? 0;
  const degraded = until > Date.now();
  return {
    degraded,
    until,
    queuedWrites: readOutbox().length,
    source: degraded ? stored?.source ?? "cache" : null,
  };
}

// ---- outbox (queued idempotent writes, replayed to Cloudflare only) --------

export interface OutboxEntry {
  /** Dedupe key: a newer write with the same key replaces the queued one. */
  key: string;
  method: string;
  path: string;
  body: unknown;
  queuedAt: number;
}

const OUTBOX_MAX = 50;
const OUTBOX_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function readOutbox(): OutboxEntry[] {
  const store = storage();
  if (!store) return [];
  try {
    const parsed = JSON.parse(store.getItem(OUTBOX_KEY) || "[]") as OutboxEntry[];
    if (!Array.isArray(parsed)) return [];
    const cutoff = Date.now() - OUTBOX_MAX_AGE_MS;
    return parsed.filter(
      (e) => e && typeof e.key === "string" && typeof e.path === "string" && e.queuedAt > cutoff
    );
  } catch {
    return [];
  }
}

function writeOutbox(entries: OutboxEntry[]): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(OUTBOX_KEY, JSON.stringify(entries.slice(-OUTBOX_MAX)));
  } catch {
    /* ignore */
  }
  notify();
}

export function enqueueOutbox(entry: Omit<OutboxEntry, "queuedAt">): void {
  const rest = readOutbox().filter((e) => e.key !== entry.key);
  writeOutbox([...rest, { ...entry, queuedAt: Date.now() }]);
}

/**
 * Replay queued writes through `send` (which must target Cloudflare, the
 * source of truth, with the CURRENT session token). 2xx = applied, drop.
 * 4xx (except 429) = Cloudflare rejected it for good, drop so it cannot
 * loop forever. 429/5xx/network = still down, keep for the next attempt
 * and stop replaying further entries this round.
 */
export async function flushOutbox(
  send: (entry: OutboxEntry) => Promise<number>
): Promise<{ applied: number; dropped: number; remaining: number }> {
  let entries = readOutbox();
  let applied = 0;
  let dropped = 0;
  let stillUnavailable = false;
  for (const entry of [...entries]) {
    let status: number;
    try {
      status = await send(entry);
    } catch {
      stillUnavailable = true;
      break; // network still down; keep everything queued
    }
    if (status >= 200 && status < 300) {
      applied++;
      entries = entries.filter((e) => e.key !== entry.key);
    } else if (isBackendUnavailableStatus(status)) {
      stillUnavailable = true;
      markBackendDegraded();
      break;
    } else {
      dropped++;
      entries = entries.filter((e) => e.key !== entry.key);
    }
  }
  writeOutbox(entries);
  // A partial flush that hit quota again must not clear the degraded flag.
  if (applied > 0 && !stillUnavailable) markBackendHealthy();
  return { applied, dropped, remaining: entries.length };
}

// ---- CMO backup-read gate ---------------------------------------------------

export interface CmoHealth {
  ok?: boolean;
  dbWritable?: boolean;
  replication?: {
    healthy?: boolean;
    /** Seconds the replica trails Cloudflare, when reported. */
    lagSeconds?: number;
  };
}

/**
 * CMO may serve allowlisted reads when it is up and its database is
 * writable. Replication health is deliberately NOT part of the gate: the
 * relay reports upstream_error while Cloudflare D1 is capped, which is
 * exactly when the seeded CMO copy needs to serve. Callers validate each
 * payload (e.g. stats accounts > 0, public rooms non-empty) so an
 * empty/unseeded database still cannot masquerade as real data.
 */
export function cmoMayServeReads(health: CmoHealth | null): boolean {
  return Boolean(health?.ok && health.dbWritable);
}

/** 25s timeout: 8s aborted on phones (slow radio + parallel calls) and
 * surfaced raw "Fetch is aborted" toasts while CMO was healthy. */
function cmoTimeoutSignal(): AbortSignal | undefined {
  try {
    return typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
      ? AbortSignal.timeout(25000)
      : undefined;
  } catch {
    return undefined;
  }
}

/** Probe CMO health at most once per 5 minutes. */
export async function probeCmoHealth(
  fetchImpl: typeof fetch = fetch
): Promise<CmoHealth | null> {
  const store = storage();
  try {
    const cached = JSON.parse(store?.getItem(CMO_HEALTH_KEY) || "null") as {
      at: number;
      health: CmoHealth;
    } | null;
    if (cached && Date.now() - cached.at < 300_000) return cached.health;
  } catch {
    /* probe fresh */
  }
  try {
    const res = await fetchImpl(`${getCmoApiBase()}/health`, {
      signal: cmoTimeoutSignal(),
    });
    if (!res.ok) return null;
    const health = (await res.json()) as CmoHealth;
    try {
      store?.setItem(CMO_HEALTH_KEY, JSON.stringify({ at: Date.now(), health }));
    } catch {
      /* ignore */
    }
    return health;
  } catch {
    return null;
  }
}

/**
 * The only GET paths CMO may serve, in the same shapes as Cloudflare.
 * Public reads plus the signed-in reads the website session token unlocks
 * on CMO. Economy (tokens/shop/purchase), account writes (exchange, link,
 * unlink, signup, privacy POST) and everything else stay Cloudflare-only
 * on the social surfaces: this client never sends CMO a social write.
 * The admin/mod GETs below are owner/mod-only reads (new accounts, player
 * search/detail, reports, bans, loading screens, announcements, appeals,
 * proposals, spectate) — without them every admin page died whenever
 * Cloudflare was capped, even though CMO holds the same accounts. Admin
 * calls go Cloudflare-first and only fall back to CMO on quota/network
 * failure (see fluxrec-admin.ts); this allowlist is the read set that
 * fallback may use.
 */
const CMO_READ_EXACT_PATHS: ReadonlySet<string> = new Set([
  // Public game-account username prefix search (People search); same
  // public DTOs Cloudflare serves, no auth, no private fields.
  "/account/search",
  "/fluxsocial/stats",
  "/fluxsocial/rooms/public",
  "/fluxsocial/creators/public",
  "/fluxsocial/rooms",
  "/fluxsocial/photos",
  "/fluxsocial/me",
  "/fluxsocial/status",
  "/fluxsocial/privacy",
  "/fluxsocial/presence",
  "/api/admin/v1/players/new",
  "/api/admin/v1/players/search",
  "/api/admin/v1/players/detail",
  "/api/admin/v1/players/online",
  "/api/admin/v1/bans/list",
  "/api/admin/v1/loading-screens/list",
  "/api/admin/v1/ban-appeals/list",
  "/api/admin/v1/announcements/list",
  "/api/admin/v1/reports/list",
  "/api/admin/v1/ban-proposals/list",
  "/api/admin/v1/troll/spectate",
  "/api/mod/v1/me",
  "/api/mod/v1/reports/list",
]);

const CMO_READ_ID_PATTERNS: readonly RegExp[] = [
  /^\/fluxsocial\/profile\/public\/[^/?#]+$/,
  /^\/fluxsocial\/photos\/public\/[^/?#]+$/,
  /^\/fluxsocial\/photo\/[^/?#]+$/,
];

/** True when `path` (query string ignored) is an allowlisted CMO read. */
export function isCmoReadPath(path: string): boolean {
  const clean = path.split(/[?#]/)[0];
  if (CMO_READ_EXACT_PATHS.has(clean)) return true;
  return CMO_READ_ID_PATTERNS.some((pattern) => pattern.test(clean));
}

/**
 * Back-compat name for the seeded public reads; the allowlist above is
 * the full set now, so membership is pattern-based — use isCmoReadPath.
 */
export const CMO_SEEDED_PUBLIC_READS: ReadonlySet<string> = new Set([
  "/fluxsocial/stats",
  "/fluxsocial/rooms/public",
  "/fluxsocial/creators/public",
]);

export function cmoMayServeRead(
  health: CmoHealth | null,
  path: string
): boolean {
  return isCmoReadPath(path) && cmoMayServeReads(health);
}

/** Back-compat alias; seeded reads use the same gate as every CMO read. */
export function cmoMayServeSeededRead(
  health: CmoHealth | null,
  path: string
): boolean {
  return cmoMayServeRead(health, path);
}

export interface CmoReadOptions<T> {
  /** Website session token for the signed-in reads. */
  token?: string;
  /**
   * Payload check (e.g. non-empty rooms, stats accounts > 0). A payload
   * that fails validation is a miss: the caller falls through to
   * Cloudflare/cache and the backup-server banner is not marked.
   */
  validate?: (data: T) => boolean;
  fetchImpl?: typeof fetch;
}

export interface CmoReadResult<T> {
  /** HTTP status from CMO, or null when CMO was never reached/gated out. */
  status: number | null;
  data: T | null;
}

/**
 * CMO read with the status preserved, for callers that must tell a CMO
 * 401 (dead session there, maybe alive on Cloudflare) from other misses.
 * A validated success marks the degraded flag with source "cmo".
 */
export async function fetchCmoReadResult<T>(
  path: string,
  opts: CmoReadOptions<T> = {}
): Promise<CmoReadResult<T>> {
  if (!isCmoReadPath(path)) return { status: null, data: null };
  const fetchImpl = opts.fetchImpl ?? fetch;
  const health = await probeCmoHealth(fetchImpl);
  if (!cmoMayServeReads(health)) return { status: null, data: null };
  try {
    const res = await fetchImpl(`${getCmoApiBase()}${path}`, {
      headers: opts.token
        ? { Authorization: `Bearer ${opts.token}` }
        : undefined,
      signal: cmoTimeoutSignal(),
    });
    if (!res.ok) return { status: res.status, data: null };
    const data = (await res.json()) as T;
    if (data === null || data === undefined) {
      return { status: res.status, data: null };
    }
    if (opts.validate && !opts.validate(data)) {
      return { status: res.status, data: null };
    }
    // CMO serving is LIVE data from the backup server, not stale cache:
    // never raise the "servers are down" popup for it (owner order
    // 2026-12-26 — the popup showed while every page worked from CMO).
    // Only last-saved-copy (cache) service and queued writes banner.
    try { storage()?.setItem(CMO_OK_KEY, String(Date.now())); } catch { /* ignore */ }
    // Unconditional: callers may have marked cache-degraded on the
    // Cloudflare 429 before trying CMO (stats/linked reads did), and
    // that stale mark must not stick once backup data is serving.
    markBackendHealthy();
    return { status: res.status, data };
  } catch {
    return { status: null, data: null };
  }
}

/**
 * CMO-first read for an allowlisted path; null on any miss (gate closed,
 * non-allowlisted path, HTTP error, network, failed validation) so the
 * caller falls through to Cloudflare, then cache.
 */
export async function fetchCmoRead<T>(
  path: string,
  opts: CmoReadOptions<T> = {}
): Promise<T | null> {
  return (await fetchCmoReadResult<T>(path, opts)).data;
}

/** Back-compat: seeded public read, same gate and allowlist as fetchCmoRead. */
export async function fetchCmoSeededRead<T>(
  path: string,
  fetchImpl: typeof fetch = fetch
): Promise<T | null> {
  return fetchCmoRead<T>(path, { fetchImpl });
}

/**
 * Back-compat name from when CMO reads were gated on verified
 * replication. The gate is now /health ok + dbWritable (see
 * cmoMayServeReads); the allowlist still applies.
 */
export async function fetchCmoReadIfReplicated<T>(
  path: string,
  fetchImpl: typeof fetch = fetch
): Promise<T | null> {
  return fetchCmoRead<T>(path, { fetchImpl });
}
