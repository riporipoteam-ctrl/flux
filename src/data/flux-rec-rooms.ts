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

import { gameAvatarUrl, getFluxRecApiBase } from "@/services/fluxrec-pairing";
import {
  enqueueOutbox,
  fetchCmoRead,
  fetchCmoReadResult,
  isBackendUnavailableStatus,
  markBackendDegraded,
  markBackendHealthy,
  readReadCache,
  tokenCacheTag,
  writeReadCache,
} from "@/services/flux-fallback";

/**
 * Cloudflare is the source of truth for writes and economy. Game-data
 * reads are CMO-first (backup server, seeded + replicated copy), then
 * Cloudflare, then the last good response from the local cache — the
 * banner labels which source served, instead of empty lists that look
 * like deleted rooms/photos. Tokens/shop/purchase stay Cloudflare-only.
 * See flux-fallback.ts for the CMO gate and allowlist.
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
  /** Original stored bytes (?width=3840); `url` alone is a 512px tile. */
  fullUrl?: string;
  caption: string;
  createdAt?: string | null;
  /** In-game photos are private (owner-only) until posted to the feed. */
  visibility: "public" | "private";
  /** True once this photo has been posted to the Flux feed. */
  postedToFeed?: boolean;
  roomId?: number | null;
  roomName?: string | null;
  cheers?: number | null;
  photographerId?: number | null;
  username?: string | null;
}

const ROOMS_API = "https://rooms.ripo-ripoteam.workers.dev";
const IMG_API = "https://img.ripo-ripoteam.workers.dev";
/** Game api worker: room photo feed + public social photo feed (live). */
const GAME_API = "https://api.ripo-ripoteam.workers.dev";

/**
 * Resolve a game image value to a loadable URL (lane D). The backend
 * sometimes sends a bare object key ("sharecamera/…/x.jpg") instead of
 * a URL — used raw it resolves relative to the page and 404s.
 * Absolute, site-relative and data/blob values pass through untouched.
 */
export function resolveGameImage(value?: string | null): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  if (/^(https?:|data:|blob:)/i.test(raw) || raw.startsWith("/")) return raw;
  const key = raw.replace(/^\/+/, "");
  return `${IMG_API}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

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
    imageUrl: resolveGameImage(directImage) ?? resolveGameImage(imageName),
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
    // Through gameAvatarUrl, not raw: bare keys expand to the img worker
    // and the DefaultProfileImage placeholder resolves to null instead
    // of rendering as a blank circle.
    creatorAvatarUrl:
      typeof r.creatorAvatarUrl === "string"
        ? gameAvatarUrl(r.creatorAvatarUrl)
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

interface CreatorPayload {
  creators?: Array<{
    accountId?: number;
    username?: string;
    displayName?: string;
    profileImage?: string;
  }>;
}

// Exact in-game picture (avatar render or camera photo); the placeholder
// default resolves to null so creator cards show their fallback, not a
// blank 1x1. Shared with admin/profile so every surface matches the game.
const creatorAvatarUrl = gameAvatarUrl;

/** Apply a batched creators payload; ids the batch omitted have no account. */
function applyCreatorBatch(data: CreatorPayload, wanted: number[]): boolean {
  if (!Array.isArray(data.creators) || data.creators.length === 0) return false;
  const found = new Set<number>();
  for (const c of data.creators) {
    if (typeof c.accountId !== "number") continue;
    found.add(c.accountId);
    creatorCache.set(c.accountId, {
      name: c.displayName || c.username || `Player ${c.accountId}`,
      avatarUrl: creatorAvatarUrl(c.profileImage),
    });
  }
  for (const id of wanted) {
    if (!found.has(id)) creatorCache.set(id, null);
  }
  return true;
}

/**
 * Label rooms with their creator's name/avatar. CMO's batched creators
 * read first, then Cloudflare's (not deployed there yet — it 404s), then
 * the public profile aggregate per creator, CMO before Cloudflare.
 * Creators with no account row (seeded templates) stay unlabelled rather
 * than getting an invented name.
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
    const ids = wanted.join(",");
    const cmo = await fetchCmoRead<CreatorPayload>(
      `/fluxsocial/creators/public?ids=${ids}`,
      { validate: (d) => Array.isArray(d.creators) && d.creators.length > 0 }
    );
    let resolved = cmo !== null && applyCreatorBatch(cmo, wanted);
    const base = getFluxRecApiBase();
    if (!resolved && base) {
      try {
        const res = await fetch(`${base}/fluxsocial/creators/public?ids=${ids}`);
        if (res.ok) {
          resolved = applyCreatorBatch(
            (await res.json()) as CreatorPayload,
            wanted
          );
          if (resolved) markBackendHealthy();
        }
      } catch {
        /* fall through to per-creator profiles */
      }
    }
    if (!resolved) {
      await Promise.all(
        wanted.map(async (id) => {
          type ProfilePayload = {
            account?: {
              username?: string;
              displayName?: string;
              profileImage?: string;
            };
          };
          let data = await fetchCmoRead<ProfilePayload>(
            `/fluxsocial/profile/public/${id}`,
            { validate: (d) => Boolean(d.account) }
          );
          if (!data && base) {
            try {
              const res = await fetch(`${base}/fluxsocial/profile/public/${id}`);
              if (res.ok) data = (await res.json()) as ProfilePayload;
            } catch {
              /* unlabelled is better than blocking the room list */
            }
          }
          const a = data?.account;
          if (a) {
            creatorCache.set(id, {
              name: a.displayName || a.username || `Player ${id}`,
              avatarUrl: creatorAvatarUrl(a.profileImage),
            });
          }
        })
      );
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

/**
 * Public Flux Rec rooms — Cloudflare first (source of truth for
 * visits/cheers; CMO counters are not replicated and read 0), CMO backup
 * only when Cloudflare fails, then the last saved copy.
 */
export async function fetchFluxRecRooms(): Promise<FluxRecRoom[] | null> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`${ROOMS_API}/rooms/hot?view=web&take=100`, {
      signal: ctrl.signal,
    });
    if (res.ok) {
      const data: unknown = await res.json();
      const list = Array.isArray(data) ? data : isRecord(data) ? data.Results : null;
      if (Array.isArray(list) && list.length > 0) {
        markBackendHealthy();
        const rooms = await enrichCreators(list.filter(isRoomCard).map(toRoom));
        writeReadCache("rooms:hot", rooms);
        return rooms;
      }
    }
  } catch {
    /* CMO, then cache, below decide — no popup before fallback runs */
  } finally {
    window.clearTimeout(timer);
  }
  const cmo = await fetchCmoRead<unknown>("/fluxsocial/rooms/public?take=100", {
    validate: (d) => pickList(d, ["rooms", "Rooms", "results", "Results"]).length > 0,
  });
  if (cmo !== null) {
    const list = pickList(cmo, ["rooms", "Rooms", "results", "Results"]).filter(isRoomLike);
    if (list.length > 0) {
      const rooms = list.map(toRoom);
      // CMO visit/cheer counters are not replicated and read 0; keep the
      // last Cloudflare-known counters from cache instead of showing
      // "0 visits" for every room while the backup serves.
      const cached = readReadCache<FluxRecRoom[]>("rooms:hot", PUBLIC_CACHE_MS) ?? [];
      const known = new Map(cached.map((r) => [r.id, r]));
      for (const room of rooms) {
        const prev = known.get(room.id);
        if (prev) {
          room.visits = Math.max(room.visits, prev.visits);
          room.cheers = Math.max(room.cheers, prev.cheers);
        }
      }
      return enrichCreators(rooms);
    }
  }
  const cachedRooms = readReadCache<FluxRecRoom[]>("rooms:hot", PUBLIC_CACHE_MS);
  if (cachedRooms) markBackendDegraded();
  return cachedRooms;
}

/**
 * Loose room check for CMO DTOs, which may use either the rooms-worker
 * shape (RoomId/Name) or the accounts-worker shape (roomId/name). The
 * strict isRoomCard below still guards the Cloudflare feed.
 */
function isRoomLike(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  const id = Number(value.RoomId ?? value.roomId ?? value.id ?? NaN);
  const name = value.Name ?? value.name;
  return Number.isFinite(id) && id > 0 && typeof name === "string" && name.length > 0;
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

/**
 * Signed-in GET. With `cmoFirst` (linked rooms/photos) the backup server
 * answers first with the same website session token, Cloudflare second,
 * cache last. Without it (shop — economy authority) Cloudflare only.
 * A 401 from both is a dead session: return null, never cache-mask it.
 * A CMO 401 with Cloudflare healthy serves Cloudflare and clears the
 * degraded flag; a CMO success marks source "cmo" and never clears it.
 */
async function authedGet<T>(
  path: string,
  token: string,
  opts: { cmoFirst?: boolean; validate?: (data: T) => boolean } = {}
): Promise<T | null> {
  const base = getFluxRecApiBase();
  const cacheKey = `authed:${tokenCacheTag(token)}:${path}`;
  if (opts.cmoFirst) {
    const cmo = await fetchCmoReadResult<T>(path, {
      token,
      validate: opts.validate,
    });
    if (cmo.data !== null) {
      writeReadCache(cacheKey, cmo.data);
      return cmo.data;
    }
    // Any CMO miss (including 401) falls through: Cloudflare decides.
  }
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

/** Payload carries a list under one of `keys` (empty list is a real answer). */
function hasList(data: unknown, keys: string[]): boolean {
  if (Array.isArray(data)) return true;
  if (!isRecord(data)) return false;
  return keys.some((k) => Array.isArray(data[k]));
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
  const data = await authedGet<unknown>("/fluxsocial/rooms", token, {
    cmoFirst: true,
    validate: (d) => hasList(d, ["rooms", "Rooms", "results", "Results"]),
  });
  return enrichCreators(
    pickList(data, ["rooms", "Rooms", "results", "Results"]).map(toRoom)
  );
}

function toPhotos(data: unknown): FluxRecPhoto[] {
  return pickList(data, ["photos", "Photos", "results", "Results"])
    .map((p, i): FluxRecPhoto => {
      const rawVis = String(p.visibility ?? p.Visibility ?? "").toLowerCase();
      // Game Accessibility is the in-game public toggle: 1 = public.
      // The accounts worker now folds it into `visibility`, but rows
      // from the api worker (room/feed) carry Accessibility directly.
      const accessibility = Number(p.Accessibility ?? p.accessibility ?? NaN);
      const isPublic =
        rawVis === "public" ||
        p.isPublic === true ||
        p.IsPublic === true ||
        accessibility === 1;
      const isPrivate =
        rawVis === "private" || p.isPrivate === true || p.IsPrivate === true;
      const url =
        resolveGameImage(
          String(
            p.url ?? p.Url ?? p.imageUrl ?? p.ImageUrl ?? p.src ??
              p.imageName ?? p.ImageName ?? ""
          )
        ) ?? "";
      const roomId = Number(p.roomId ?? p.RoomId ?? NaN);
      const photographerId = Number(
        p.photographerId ?? p.PlayerId ?? p.playerId ?? NaN
      );
      return {
        // The server sends `imageId` / `takenAt` (see accounts worker
        // /fluxsocial/photos); older shapes fall back to id / createdAt.
        id: String(p.imageId ?? p.ImageId ?? p.id ?? p.Id ?? p.photoId ?? `photo-${i}`),
        url,
        fullUrl:
          resolveGameImage(String(p.fullUrl ?? p.FullUrl ?? "")) ??
          (url ? `${url}${url.includes("?") ? "&" : "?"}width=3840` : undefined),
        // Caption is the camera Description; the accounts worker used
        // to drop it, so public photos lost their caption on the site.
        caption: String(
          p.caption ?? p.Caption ?? p.description ?? p.Description ??
            p.title ?? p.Title ?? ""
        ),
        createdAt: (p.takenAt ?? p.TakenAt ?? p.createdAt ?? p.CreatedAt ?? null) as string | null,
        // Default private: an in-game photo stays owner-only until the
        // player marks it Public in game or posts it to the feed.
        visibility: isPublic && !isPrivate ? "public" : "private",
        postedToFeed: Boolean(p.postedToFeed ?? p.PostedToFeed ?? isPublic),
        roomId: Number.isFinite(roomId) && roomId > 0 ? roomId : null,
        roomName:
          typeof p.roomName === "string" && p.roomName ? p.roomName : null,
        cheers:
          typeof p.cheerCount === "number"
            ? p.cheerCount
            : typeof p.CheerCount === "number"
              ? p.CheerCount
              : typeof p.cheers === "number"
                ? p.cheers
                : null,
        photographerId:
          Number.isFinite(photographerId) && photographerId > 0
            ? photographerId
            : null,
        username:
          typeof p.username === "string" && p.username ? p.username : null,
      };
    })
    .filter((p) => p.url);
}

/** Photos the linked game account took in game. Private until posted. */
export async function fetchLinkedPhotos(token: string): Promise<FluxRecPhoto[]> {
  return toPhotos(
    await authedGet<unknown>("/fluxsocial/photos", token, {
      cmoFirst: true,
      validate: (d) => hasList(d, ["photos", "Photos", "results", "Results"]),
    })
  );
}

/** A game account's public in-game photos (profile Photos tab). */
export async function fetchPublicPhotos(accountId: number): Promise<FluxRecPhoto[]> {
  const cacheKey = `photos:public:${accountId}`;
  const cmo = await fetchCmoRead<unknown>(
    `/fluxsocial/photos/public/${accountId}`,
    { validate: (d) => hasList(d, ["photos", "Photos", "results", "Results"]) }
  );
  if (cmo !== null) {
    const photos = toPhotos(cmo);
    writeReadCache(cacheKey, photos);
    return photos;
  }
  const base = getFluxRecApiBase();
  if (!base) return readReadCache<FluxRecPhoto[]>(cacheKey, PUBLIC_CACHE_MS) ?? [];
  try {
    const res = await fetch(`${base}/fluxsocial/photos/public/${accountId}`);
    if (!res.ok) {
      if (isBackendUnavailableStatus(res.status)) markBackendDegraded();
      return readReadCache<FluxRecPhoto[]>(cacheKey, PUBLIC_CACHE_MS) ?? [];
    }
    const photos = toPhotos(await res.json());
    markBackendHealthy();
    writeReadCache(cacheKey, photos);
    return photos;
  } catch {
    markBackendDegraded();
    return readReadCache<FluxRecPhoto[]>(cacheKey, PUBLIC_CACHE_MS) ?? [];
  }
}

/**
 * Public photos taken in one room (room page PHOTOS tab). The api
 * worker's room feed only serves Accessibility=public ShareCamera
 * photos; private/friends photos never leave the owner session.
 * Returns null on failure so the page can say so honestly instead of
 * "no photos yet".
 */
export async function fetchRoomPhotos(
  roomId: number
): Promise<FluxRecPhoto[] | null> {
  if (!roomId) return [];
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(
      `${GAME_API}/api/images/v4/room/${roomId}?take=60`,
      { signal: ctrl.signal }
    );
    if (!res.ok) return null;
    const data: unknown = await res.json();
    const photos = toPhotos(Array.isArray(data) ? data : { photos: [] });
    // Belt and braces: never render a non-public row from this feed.
    return photos.filter((p) => p.visibility === "public");
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Newest public in-game photos for the home feed. A photo the player
 * marked Public + Save in the camera appears here with its caption —
 * no separate website post needed. Null on failure (feed keeps posts).
 */
export async function fetchPublicPhotoFeed(
  take = 20
): Promise<FluxRecPhoto[] | null> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(
      `${GAME_API}/api/social/v1/photos/feed?take=${take}`,
      { signal: ctrl.signal }
    );
    if (!res.ok) return null;
    return toPhotos(await res.json()).filter(
      (p) => p.visibility === "public"
    );
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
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
    markBackendHealthy();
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
    extraMedia: [{ type: "image", url: photo.fullUrl || photo.url }],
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

export interface FluxRecStats { playersOnline: number | null; accounts: number; }

function parseStats(d: Record<string, unknown>): FluxRecStats | null {
  const playersOnline = Number(d.playersOnline ?? d.online ?? NaN);
  const accounts = Number(d.accounts ?? d.totalAccounts ?? NaN);
  if (!Number.isFinite(playersOnline) && !Number.isFinite(accounts)) return null;
  return {
    playersOnline: Number.isFinite(playersOnline) ? playersOnline : 0,
    accounts: Number.isFinite(accounts) ? accounts : 0,
  };
}

/**
 * Players online — Cloudflare first (presence is not replicated to CMO,
 * whose 90s in-memory count diverges), CMO only when Cloudflare fails.
 * Never serve a cached online count: stale presence is wrong presence.
 */
export async function fetchFluxRecStats(): Promise<FluxRecStats | null> {
  const base = getFluxRecApiBase();
  if (base) {
    try {
      const res = await fetch(`${base}/fluxsocial/stats`, { cache: "no-store" });
      if (res.ok) {
        const stats = parseStats((await res.json()) as Record<string, unknown>);
        if (stats && stats.accounts > 0) {
          markBackendHealthy();
          return stats;
        }
      }
    } catch {
      /* CMO below decides; no popup before fallback runs */
    }
  }
  const cmo = await fetchCmoRead<Record<string, unknown>>("/fluxsocial/stats", {
    validate: (d) => {
      const stats = parseStats(d);
      return stats !== null && stats.accounts > 0;
    },
  });
  if (!cmo) return null;
  const stats = parseStats(cmo);
  // Presence is not replicated to CMO; its 0 is unknown, not "0 online".
  return stats ? { ...stats, playersOnline: null } : null;
}

export interface PublicGameStats { level: number; xp: number; friendCount: number; roomCount: number; }

function parseGameStats(d: Record<string, unknown>): PublicGameStats | null {
  if (typeof d.level !== "number") return null;
  return {
    level: d.level,
    xp: typeof d.xp === "number" ? d.xp : 0,
    friendCount: typeof d.friendCount === "number" ? d.friendCount : 0,
    roomCount: typeof d.roomCount === "number" ? d.roomCount : Array.isArray(d.rooms) ? d.rooms.length : 0,
  };
}

/**
 * Level/XP + friend/room counts from the public profile aggregate —
 * CMO backup first, then Cloudflare, then the last saved copy.
 */
export async function fetchPublicGameStats(accountId: number): Promise<PublicGameStats | null> {
  const cacheKey = `gamestats:${accountId}`;
  const cmo = await fetchCmoRead<Record<string, unknown>>(
    `/fluxsocial/profile/public/${accountId}`,
    { validate: (d) => parseGameStats(d) !== null }
  );
  if (cmo) {
    const stats = parseGameStats(cmo);
    if (stats) {
      writeReadCache(cacheKey, stats);
      return stats;
    }
  }
  const base = getFluxRecApiBase();
  if (!base) return readReadCache<PublicGameStats>(cacheKey, PUBLIC_CACHE_MS);
  try {
    const res = await fetch(`${base}/fluxsocial/profile/public/${accountId}`);
    if (!res.ok) {
      if (isBackendUnavailableStatus(res.status)) markBackendDegraded();
      return readReadCache<PublicGameStats>(cacheKey, PUBLIC_CACHE_MS);
    }
    const stats = parseGameStats((await res.json()) as Record<string, unknown>);
    if (!stats) return null;
    markBackendHealthy();
    writeReadCache(cacheKey, stats);
    return stats;
  } catch {
    markBackendDegraded();
    return readReadCache<PublicGameStats>(cacheKey, PUBLIC_CACHE_MS);
  }
}
