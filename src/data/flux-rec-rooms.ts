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
  const rawTags = (r.Tags ?? r.tags ?? []) as Array<{ Tag?: string } | string>;
  const tags = rawTags
    .map((t) => (typeof t === "string" ? t : t.Tag ?? ""))
    .filter((t) => t && t.toLowerCase() !== "rro");
  const stats = (r.Stats ?? r.stats ?? {}) as Record<string, unknown>;
  return {
    id: String(roomId || r.id || Math.random().toString(36).slice(2)),
    roomId,
    name: String(r.Name ?? r.name ?? "Untitled room"),
    description: String(r.Description ?? r.description ?? ""),
    imageUrl: imageName ? `${IMG_API}/${imageName}` : null,
    maxPlayers: Number(r.MaxPlayers ?? r.maxPlayers ?? 0),
    isRRO: Boolean(r.IsRRO ?? r.isRRO ?? false),
    tags,
    visits: Number(stats.VisitCount ?? stats.visitCount ?? 0),
    cheers: Number(stats.CheerCount ?? stats.cheerCount ?? 0),
    favorites: Number(stats.FavoriteCount ?? stats.favoriteCount ?? 0),
  };
}

/** Public Flux Rec rooms — live from the game backend. */
export async function fetchFluxRecRooms(): Promise<FluxRecRoom[] | null> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`${ROOMS_API}/rooms/hot?view=web`, { signal: ctrl.signal });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    const list = Array.isArray(data) ? data : isRecord(data) ? data.Results : null;
    if (!Array.isArray(list)) return null;
    return list.filter(isRoomCard).map(toRoom);
  } catch {
    return null;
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
  if (!base) return null;
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`${base}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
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
  return pickList(data, ["rooms", "Rooms", "results", "Results"]).map(toRoom);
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
    if (!res.ok) return [];
    return toPhotos(await res.json());
  } catch {
    return [];
  }
}

/** In-game token balance, synced live from the game backend. */
export async function fetchGameTokens(accountId: number): Promise<number | null> {
  const base = getFluxRecApiBase();
  if (!base) return null;
  try {
    const res = await fetch(`${base}/fluxsocial/tokens/public/${accountId}`);
    if (!res.ok) return null;
    const data = (await res.json()) as { tokens?: number };
    return typeof data.tokens === "number" ? data.tokens : null;
  } catch {
    return null;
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
    return res.ok;
  } catch {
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
