/**
 * Flux Rec room data — REAL data from the game backend.
 *
 * Public rooms come from the rooms worker:
 *   GET https://rooms.ripo-ripoteam.workers.dev/rooms/hot?view=web
 * Room thumbnails resolve against the img worker:
 *   https://img.ripo-ripoteam.workers.dev/{ImageName}
 *
 * When a Flux Social account is linked to a Flux Rec game account, the
 * accounts worker serves the player's own rooms and photos:
 *   GET {base}/fluxsocial/rooms  (Bearer website session token)
 *   GET {base}/fluxsocial/photos (Bearer website session token)
 *
 * The same worker sells Flux Rec+ and room boosts for the player's GAME
 * tokens (not Flux Coins — those are the site's own currency):
 *   GET {base}/fluxsocial/shop
 *   POST {base}/fluxsocial/shop/purchase
 */

import { getFluxRecApiBase } from "@/services/fluxrec-pairing";
import {
  enqueueOutbox,
  fetchCmoReadIfReplicated,
  isBackendUnavailableStatus,
  markBackendDegraded,
  markBackendHealthy,
  readReadCache,
  tokenCacheTag,
  writeReadCache,
} from "@/services/flux-fallback";

/**
 * Cloudflare is the source of truth. When its Workers quota is exhausted
 * (429/1027) or it 5xxs, these reads serve the last good response from the
 * local cache (banner labels it as saved data) instead of empty lists that
 * look like deleted rooms/photos. CMO only ever serves a read once its
 * /health proves verified replication — see flux-fallback.ts.
 */
const PUBLIC_CACHE_MS = 7 * 24 * 60 * 60 * 1000;
const AUTHED_CACHE_MS = 24 * 60 * 60 * 1000;

export interface FluxRecRoom {
  id: string;
  roomId: number;
  name: string;
  description: string;
  imageUrl: string | null;
  maxPlayers: number;
  isRRO: boolean;
  tags: string[];
  visits: number;
  cheers: number;
  favorites: number;
  /** Game account that created the room, when the backend sends it. */
  creatorAccountId: number | null;
  creatorName: string | null;
  creatorAvatarUrl: string | null;
  /** Private (Accessibility 0) — only ever true on the owner's own list. */
  isPrivate: boolean;
}

export interface FluxRecPhoto {
  id: string;
  url: string;
  caption: string;
  createdAt?: string | null;
  /** In-game photos are private (owner-only) until posted to the feed. */
  visibility: "public" | "private";
  /** True once this photo has been posted to the Flux feed. */
  postedToFeed?: boolean;
}

const ROOMS_API = "https://rooms.ripo-ripoteam.workers.dev";
const IMG_API = "https://img.ripo-ripoteam.workers.dev";

function toRoom(r: Record<string, unknown>): FluxRecRoom {
  const roomId = Number(r.RoomId ?? r.roomId ?? r.id ?? 0);
  const imageName = String(r.ImageName ?? r.imageName ?? "");
  const directImage = typeof r.imageUrl === "string" && r.imageUrl ? r.imageUrl : null;
  const rawTags = (r.Tags ?? r.tags ?? []) as Array<{ Tag?: string } | string>;
  const tags = rawTags
    .map((t) => (typeof t === "string" ? t : t.Tag ?? ""))
    .filter((t) => t && t.toLowerCase() !== "rro");
  const stats = (r.Stats ?? r.stats ?? {}) as Record<string, unknown>;
  const creatorId = Number(r.CreatorAccountId ?? r.creatorAccountId ?? 0);
  const accessibility = Number(r.Accessibility ?? r.accessibility ?? NaN);
  return {
    id: String(roomId || r.id || Math.random().toString(36).slice(2)),
    roomId,
    name: String(r.Name ?? r.name ?? "Untitled room"),
    description: String(r.Description ?? r.description ?? ""),
    imageUrl: directImage ?? (imageName ? `${IMG_API}/${imageName}` : null),
    maxPlayers: Number(r.MaxPlayers ?? r.maxPlayers ?? 0),
    isRRO: Boolean(r.IsRRO ?? r.isRRO ?? false),
    tags,
    // Two wire shapes: the rooms worker nests counters under Stats, the
    // accounts worker's /fluxsocial/rooms sends them flat. Reading only the
    // nested shape made every "Your rooms" card show 0 visits / 0 cheers.
    visits: Number(stats.VisitCount ?? stats.visitCount ?? r.visits ?? r.Visits ?? 0),
    cheers: Number(stats.CheerCount ?? stats.cheerCount ?? r.cheers ?? r.Cheers ?? 0),
    favorites: Number(stats.FavoriteCount ?? stats.favoriteCount ?? r.favorites ?? r.Favorites ?? 0),
    creatorAccountId: creatorId > 0 ? creatorId : null,
    creatorName:
      typeof r.creatorName === "string" && r.creatorName ? r.creatorName : null,
    creatorAvatarUrl:
      typeof r.creatorAvatarUrl === "string" && r.creatorAvatarUrl
        ? r.creatorAvatarUrl
        : null,
    // RoomAccessibility: Private=0, Public=1, Unlisted=2.
    isPrivate: r.isPrivate === true || accessibility === 0,
  };
}

interface CreatorCard {
  name: string;
  avatarUrl: string | null;
}

/** Creator cards are stable for a page session; never refetch on focus. */
const creatorCache = new Map<number, CreatorCard | null>();

/**
 * Label rooms with their creator's name/avatar. One batched accounts call
 * for every distinct creator in the list; if that endpoint is not deployed
 * yet, fall back to the public profile aggregate per creator (heavier, but
 * only for the handful of distinct creators a room list carries). Creators
 * with no account row (seeded templates) stay unlabelled rather than
 * getting an invented name.
 */
async function enrichCreators(rooms: FluxRecRoom[]): Promise<FluxRecRoom[]> {
  const wanted = [
    ...new Set(
      rooms
        .map((r) => r.creatorAccountId)
        .filter((id): id is number => id !== null && !creatorCache.has(id))
    ),
  ];
  if (wanted.length > 0) {
    const base = getFluxRecApiBase();
    let resolved = false;
    if (base) {
      try {
        const res = await fetch(
          `${base}/fluxsocial/creators/public?ids=${wanted.join(",")}`
        );
        if (res.ok) {
          const data = (await res.json()) as {
            creators?: Array<{
              accountId?: number;
              username?: string;
              displayName?: string;
              profileImage?: string;
            }>;
          };
          const found = new Set<number>();
          for (const c of data.creators ?? []) {
            if (typeof c.accountId !== "number") continue;
            found.add(c.accountId);
            creatorCache.set(c.accountId, {
              name: c.displayName || c.username || `Player ${c.accountId}`,
              avatarUrl: c.profileImage ? `${IMG_API}/${c.profileImage}` : null,
            });
          }
          for (const id of wanted) {
            if (!found.has(id)) creatorCache.set(id, null);
          }
          resolved = true;
        }
      } catch {
        /* fall through to per-creator profiles */
      }
      if (!resolved) {
        await Promise.all(
          wanted.map(async (id) => {
            try {
              const res = await fetch(`${base}/fluxsocial/profile/public/${id}`);
              if (!res.ok) return;
              const data = (await res.json()) as {
                account?: {
                  username?: string;
                  displayName?: string;
                  profileImage?: string;
                };
              };
              const a = data.account;
              if (a) {
                creatorCache.set(id, {
                  name: a.displayName || a.username || `Player ${id}`,
                  avatarUrl: a.profileImage ? `${IMG_API}/${a.profileImage}` : null,
                });
              }
            } catch {
              /* unlabelled is better than blocking the room list */
            }
          })
        );
      }
    }
  }
  return rooms.map((room) => {
    const card =
      room.creatorAccountId !== null
        ? creatorCache.get(room.creatorAccountId)
        : undefined;
    if (!card) return room;
    return { ...room, creatorName: card.name, creatorAvatarUrl: card.avatarUrl };
  });
}

/** Public Flux Rec rooms — live from the game backend. */
export async function fetchFluxRecRooms(): Promise<FluxRecRoom[] | null> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 8000);
  try {
    // take=100 explicitly: the public list must be ALL public rooms, not
    // whatever page size the feed defaults to.
    const res = await fetch(`${ROOMS_API}/rooms/hot?view=web&take=100`, {
      signal: ctrl.signal,
    });
    if (!res.ok) {
      if (isBackendUnavailableStatus(res.status)) markBackendDegraded();
      return readReadCache<FluxRecRoom[]>("rooms:hot", PUBLIC_CACHE_MS);
    }
    const data: unknown = await res.json();
    const list = Array.isArray(data) ? data : isRecord(data) ? data.Results : null;
    if (!Array.isArray(list)) return readReadCache<FluxRecRoom[]>("rooms:hot", PUBLIC_CACHE_MS);
    markBackendHealthy();
    const rooms = await enrichCreators(list.filter(isRoomCard).map(toRoom));
    writeReadCache("rooms:hot", rooms);
    return rooms;
  } catch {
    markBackendDegraded();
    return readReadCache<FluxRecRoom[]>("rooms:hot", PUBLIC_CACHE_MS);
  } finally {
    window.clearTimeout(timer);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Reject malformed cards individually so one bad entry cannot hide the feed. */
function isRoomCard(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  return (
    typeof value.RoomId === "number" && Number.isFinite(value.RoomId) &&
    typeof value.Name === "string" &&
    (value.Description == null || typeof value.Description === "string") &&
    (value.ImageName == null || typeof value.ImageName === "string") &&
    (value.MaxPlayers == null || (typeof value.MaxPlayers === "number" && Number.isFinite(value.MaxPlayers))) &&
    (value.IsRRO == null || typeof value.IsRRO === "boolean") &&
    (value.Tags == null || (Array.isArray(value.Tags) && value.Tags.every(
      (tag: unknown) => typeof tag === "string" || (isRecord(tag) && typeof tag.Tag === "string")
    ))) &&
    (value.Stats == null || (isRecord(value.Stats) && Object.values(value.Stats).every(
      (stat) => typeof stat === "number" && Number.isFinite(stat)
    )))
  );
}

async function authedGet<T>(path: string, token: string): Promise<T | null> {
  const base = getFluxRecApiBase();
  const cacheKey = `authed:${tokenCacheTag(token)}:${path}`;
  if (!base) return readReadCache<T>(cacheKey, AUTHED_CACHE_MS);
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`${base}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: ctrl.signal,
    });
    if (!res.ok) {
      // 401 is a real answer (dead session): never mask it with cache.
      if (res.status === 401) return null;
      if (isBackendUnavailableStatus(res.status)) markBackendDegraded();
      return readReadCache<T>(cacheKey, AUTHED_CACHE_MS);
    }
    const data = (await res.json()) as T;
    markBackendHealthy();
    writeReadCache(cacheKey, data);
    return data;
  } catch {
    markBackendDegraded();
    return readReadCache<T>(cacheKey, AUTHED_CACHE_MS);
  } finally {
    window.clearTimeout(timer);
  }
}

function pickList(data: unknown, keys: string[]): Array<Record<string, unknown>> {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    for (const k of keys) {
      const v = (data as Record<string, unknown>)[k];
      if (Array.isArray(v)) return v as Array<Record<string, unknown>>;
    }
  }
  return [];
}

/** The linked game account's own rooms. */
export async function fetchLinkedRooms(token: string): Promise<FluxRecRoom[]> {
  const data = await authedGet<unknown>("/fluxsocial/rooms", token);
  return enrichCreators(
    pickList(data, ["rooms", "Rooms", "results", "Results"]).map(toRoom)
  );
}

function toPhotos(data: unknown): FluxRecPhoto[] {
  return pickList(data, ["photos", "Photos", "results", "Results"]).map(
    (p, i): FluxRecPhoto => {
      const rawVis = String(p.visibility ?? p.Visibility ?? "").toLowerCase();
      const isPublic =
        rawVis === "public" || p.isPublic === true || p.IsPublic === true;
      const isPrivate =
        rawVis === "private" || p.isPrivate === true || p.IsPrivate === true;
      return {
        // The server sends `imageId` / `takenAt` (see accounts worker
        // /fluxsocial/photos); older shapes fall back to id / createdAt.
        id: String(p.imageId ?? p.ImageId ?? p.id ?? p.Id ?? p.photoId ?? `photo-${i}`),
        url: String(
          p.url ?? p.Url ?? p.imageUrl ?? p.ImageUrl ?? p.src ?? ""
        ),
        caption: String(p.caption ?? p.Caption ?? p.title ?? p.Title ?? ""),
        createdAt: (p.takenAt ?? p.TakenAt ?? p.createdAt ?? p.CreatedAt ?? null) as string | null,
        // Default private: an in-game photo stays owner-only until the
        // user posts it to the feed (see postPhotoToFeed).
        visibility: isPublic && !isPrivate ? "public" : "private",
        postedToFeed: Boolean(p.postedToFeed ?? p.PostedToFeed ?? isPublic),
      };
    }
  ).filter((p) => p.url);
}

/** Photos the linked game account took in game. Private until posted. */
export async function fetchLinkedPhotos(token: string): Promise<FluxRecPhoto[]> {
  return toPhotos(await authedGet<unknown>("/fluxsocial/photos", token));
}

/** A game account's public in-game photos (profile Photos tab). */
export async function fetchPublicPhotos(accountId: number): Promise<FluxRecPhoto[]> {
  const base = getFluxRecApiBase();
  if (!base) return [];
  try {
    const res = await fetch(`${base}/fluxsocial/photos/public/${accountId}`);
    if (!res.ok) {
      if (isBackendUnavailableStatus(res.status)) markBackendDegraded();
      return readReadCache<FluxRecPhoto[]>(`photos:public:${accountId}`, PUBLIC_CACHE_MS) ?? [];
    }
    const photos = toPhotos(await res.json());
    writeReadCache(`photos:public:${accountId}`, photos);
    return photos;
  } catch {
    markBackendDegraded();
    return readReadCache<FluxRecPhoto[]>(`photos:public:${accountId}`, PUBLIC_CACHE_MS) ?? [];
  }
}

/** In-game token balance, synced live from the game backend. */
export async function fetchGameTokens(accountId: number): Promise<number | null> {
  const base = getFluxRecApiBase();
  if (!base) return null;
  try {
    const res = await fetch(`${base}/fluxsocial/tokens/public/${accountId}`);
    if (!res.ok) {
      if (isBackendUnavailableStatus(res.status)) markBackendDegraded();
      return readReadCache<number>(`tokens:${accountId}`, 60 * 60 * 1000);
    }
    const data = (await res.json()) as { tokens?: number };
    if (typeof data.tokens === "number") writeReadCache(`tokens:${accountId}`, data.tokens);
    return typeof data.tokens === "number" ? data.tokens : null;
  } catch {
    markBackendDegraded();
    return readReadCache<number>(`tokens:${accountId}`, 60 * 60 * 1000);
  }
}

/**
 * Persist one photo's visibility server-side (accounts worker
 * PATCH /fluxsocial/photos/:imageId). Returns true on success.
 */
export async function setPhotoVisibility(
  token: string,
  photoId: string,
  visibility: "public" | "private"
): Promise<boolean> {
  const base = getFluxRecApiBase();
  if (!base) return false;
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(
      `${base}/fluxsocial/photos/${encodeURIComponent(photoId)}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ visibility }),
        signal: ctrl.signal,
      }
    );
    if (res.ok) {
      markBackendHealthy();
      return true;
    }
    if (isBackendUnavailableStatus(res.status)) {
      // Idempotent write: queue it for replay to Cloudflare (source of
      // truth) instead of losing the user's visibility choice.
      markBackendDegraded();
      enqueueOutbox({
        key: `photo-visibility:${photoId}`,
        method: "PATCH",
        path: `/fluxsocial/photos/${encodeURIComponent(photoId)}`,
        body: { visibility },
      });
    }
    return false;
  } catch {
    markBackendDegraded();
    enqueueOutbox({
      key: `photo-visibility:${photoId}`,
      method: "PATCH",
      path: `/fluxsocial/photos/${encodeURIComponent(photoId)}`,
      body: { visibility },
    });
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Post a private in-game photo to the Flux feed with optional text.
 * The feed post is the public artifact; when a linked-account token is
 * given the photo is also marked public server-side (see
 * setPhotoVisibility), so the badge survives a reload. The post itself
 * still succeeds if the visibility call fails.
 * Returns the new post id.
 */
export async function postPhotoToFeed(
  photo: FluxRecPhoto,
  authorId: string,
  text: string,
  token?: string
): Promise<string> {
  const { createPost } = await import("@/services/posts");
  const postId = await createPost({
    authorId,
    text: text.trim() || photo.caption || "From Flux Rec",
    extraMedia: [{ type: "image", url: photo.url }],
  });
  if (token) {
    const ok = await setPhotoVisibility(token, photo.id, "public");
    if (!ok) console.warn("postPhotoToFeed: could not persist photo visibility");
  }
  return postId;
}

export function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return `${n}`;
}

/** Shop item ids — 'plus' is Flux Rec+ (1 month), the rest are room-boost packs. */
export type FluxRecShopItemId = "plus" | "roomBoost3" | "roomBoost10";

export interface FluxRecShopItem {
  id: FluxRecShopItemId;
  name: string;
  description: string;
  /** Price in GAME tokens (not Flux Coins). */
  price: number;
  /** Room boosts granted (boost packs only). */
  boosts?: number;
}

export interface FluxRecShop {
  /** Game token balance. */
  tokens: number;
  hasPlus: boolean;
  plusUntil: string | null;
  /** Flux Rec+ price in tokens, or null when unconfigured. */
  plusPrice: number | null;
  items: FluxRecShopItem[];
}

export interface FluxRecShopPurchase {
  item: FluxRecShopItemId;
  /** Token balance after the purchase (null when the re-read failed — re-fetch the shop). */
  tokens: number | null;
  hasPlus: boolean;
  plusUntil: string | null;
  boostsGranted?: number;
}

/** The linked account's shop state: token balance, Plus state, and the catalog. */
export async function fetchShop(token: string): Promise<FluxRecShop | null> {
  return authedGet<FluxRecShop>("/fluxsocial/shop", token);
}

/**
 * Buy a shop item for game tokens. Returns the purchase on success, or the
 * server's error code (insufficient_funds, already_owned, price changed, …)
 * so the page can say why it failed.
 */
export async function purchaseShopItem(
  token: string,
  item: FluxRecShopItemId
): Promise<
  | { ok: true; purchase: FluxRecShopPurchase }
  | { ok: false; error: string }
> {
  const base = getFluxRecApiBase();
  if (!base) return { ok: false, error: "shop unavailable" };
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(`${base}/fluxsocial/shop/purchase`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ item }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      let code = "purchase failed";
      try {
        const body = (await res.json()) as { error?: unknown };
        if (typeof body?.error === "string" && body.error) code = body.error;
      } catch {
        // Keep the generic message.
      }
      return { ok: false, error: code };
    }
    return { ok: true, purchase: (await res.json()) as FluxRecShopPurchase };
  } catch {
    return { ok: false, error: "shop unavailable" };
  } finally {
    window.clearTimeout(timer);
  }
}

export interface FluxRecStats { playersOnline: number; accounts: number; }

/** Live players-online + total accounts from the accounts worker. Null when unavailable. */
export async function fetchFluxRecStats(): Promise<FluxRecStats | null> {
  const base = getFluxRecApiBase();
  if (!base) return null;
  try {
    const res = await fetch(`${base}/fluxsocial/stats`);
    if (!res.ok) {
      if (isBackendUnavailableStatus(res.status)) {
        markBackendDegraded();
        // CMO serves this only after verified replication (gate inside);
        // until then this returns null and the cached stats show instead
        // of CMO's empty-database zeros.
        const cmo = await fetchCmoReadIfReplicated<Record<string, unknown>>("/fluxsocial/stats");
        if (cmo) {
          const online = Number(cmo.playersOnline ?? cmo.online ?? NaN);
          const total = Number(cmo.accounts ?? cmo.totalAccounts ?? NaN);
          if (Number.isFinite(online) || Number.isFinite(total)) {
            return {
              playersOnline: Number.isFinite(online) ? online : 0,
              accounts: Number.isFinite(total) ? total : 0,
            };
          }
        }
      }
      return readReadCache<FluxRecStats>("stats", PUBLIC_CACHE_MS);
    }
    const d = (await res.json()) as Record<string, unknown>;
    const playersOnline = Number(d.playersOnline ?? d.online ?? NaN);
    const accounts = Number(d.accounts ?? d.totalAccounts ?? NaN);
    if (!Number.isFinite(playersOnline) && !Number.isFinite(accounts)) return null;
    const stats = {
      playersOnline: Number.isFinite(playersOnline) ? playersOnline : 0,
      accounts: Number.isFinite(accounts) ? accounts : 0,
    };
    writeReadCache("stats", stats);
    return stats;
  } catch {
    markBackendDegraded();
    return readReadCache<FluxRecStats>("stats", PUBLIC_CACHE_MS);
  }
}

export interface PublicGameStats { level: number; xp: number; friendCount: number; roomCount: number; }

/** Level/XP + friend/room counts from the public profile aggregate. */
export async function fetchPublicGameStats(accountId: number): Promise<PublicGameStats | null> {
  const base = getFluxRecApiBase();
  if (!base) return null;
  try {
    const res = await fetch(`${base}/fluxsocial/profile/public/${accountId}`);
    if (!res.ok) {
      if (isBackendUnavailableStatus(res.status)) markBackendDegraded();
      return readReadCache<PublicGameStats>(`gamestats:${accountId}`, PUBLIC_CACHE_MS);
    }
    const d = (await res.json()) as Record<string, unknown>;
    if (typeof d.level !== "number") return null;
    const stats = {
      level: d.level,
      xp: typeof d.xp === "number" ? d.xp : 0,
      friendCount: typeof d.friendCount === "number" ? d.friendCount : 0,
      roomCount: typeof d.roomCount === "number" ? d.roomCount : Array.isArray(d.rooms) ? d.rooms.length : 0,
    };
    writeReadCache(`gamestats:${accountId}`, stats);
    return stats;
  } catch {
    markBackendDegraded();
    return readReadCache<PublicGameStats>(`gamestats:${accountId}`, PUBLIC_CACHE_MS);
  }
}
