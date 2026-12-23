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
 *  4. CMO read replica — the CMO vm-server may serve reads ONLY once its
 *     /health proves verified two-way replication with Cloudflare
 *     (`replication.healthy === true`). Until then it holds no production
 *     accounts, so serving from it would split the data. The gate below
 *     keeps it inert today and makes the flip a server-side signal, not a
 *     client release. CMO never receives writes from this client.
 */

const CACHE_PREFIX = "fluxrec.cache.v1:";
const OUTBOX_KEY = "fluxrec.outbox.v1";
const DEGRADED_KEY = "fluxrec.degraded.v1";
const CMO_HEALTH_KEY = "fluxrec.cmo-health.v1";

export const FLUX_DEGRADED_EVENT = "fluxrec:degraded-changed";

/** CMO vm-server base. Read-replica candidate only; see gate below. */
export function getCmoApiBase(): string {
  const raw =
    typeof process !== "undefined"
      ? process.env?.NEXT_PUBLIC_FLUXREC_CMO_API?.trim()
      : "";
  return (raw || "https://vm-server-studio.azurewebsites.net").replace(/\/+$/, "");
}

/** 429 (incl. Cloudflare quota error 1027) and 5xx mean "backend busy/down",
 *  as opposed to 4xx which is a real answer about the request. */
export function isBackendUnavailableStatus(status: number): boolean {
  return status === 429 || status >= 500;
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

export interface DegradedState {
  degraded: boolean;
  /** Epoch ms until which we consider the backend degraded without probing. */
  until: number;
  queuedWrites: number;
}

export function markBackendDegraded(backoffMs = 120_000): void {
  const store = storage();
  if (!store) return;
  try {
    const until = Date.now() + backoffMs;
    const prev = Number(store.getItem(DEGRADED_KEY) || 0);
    if (until > prev) store.setItem(DEGRADED_KEY, String(until));
  } catch {
    /* ignore */
  }
  notify();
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
  const store = storage();
  let until = 0;
  try {
    until = Number(store?.getItem(DEGRADED_KEY) || 0);
  } catch {
    until = 0;
  }
  return {
    degraded: until > Date.now(),
    until,
    queuedWrites: readOutbox().length,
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

// ---- CMO read-replica gate --------------------------------------------------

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
 * CMO may serve reads only when it proves verified replication from
 * Cloudflare. Today's live /health ({ok, dbWritable, online:0}) has no
 * replication field and 0 accounts, so this is false and CMO serves
 * nothing — no split-brain reads from an empty database.
 */
export function cmoMayServeReads(health: CmoHealth | null): boolean {
  if (!health?.ok || !health.dbWritable) return false;
  if (health.replication?.healthy !== true) return false;
  const lag = health.replication.lagSeconds;
  return lag === undefined || (Number.isFinite(lag) && lag <= 300);
}

/** Probe CMO health at most once per 5 minutes; only call when degraded. */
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
    const res = await fetchImpl(`${getCmoApiBase()}/health`);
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
 * Read-through to CMO for a public GET path, gated on verified replication.
 * Returns null (caller serves cache) whenever the gate is closed — which is
 * the case until two-way sync is proven in production.
 */
export async function fetchCmoReadIfReplicated<T>(
  path: string,
  fetchImpl: typeof fetch = fetch
): Promise<T | null> {
  const health = await probeCmoHealth(fetchImpl);
  if (!cmoMayServeReads(health)) return null;
  try {
    const res = await fetchImpl(`${getCmoApiBase()}${path}`);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}
