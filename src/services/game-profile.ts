/**
 * Public Flux Rec game profile — the game side of a Flux social profile.
 *
 * Source endpoints (already used elsewhere in the app):
 *   GET {accounts}/fluxsocial/profile/public/{accountId}  (CMO backup first,
 *       then Cloudflare — same order as fetchPublicGameStats)
 *   GET https://accounts.ripo-ripoteam.workers.dev/account/{accountId}
 *       (identity fallback used by users.ts healGameIdentity)
 *
 * The payload shape has drifted between servers: stats arrive flat
 * ({level, friendCount, rooms}) while identity arrives nested
 * ({account:{username, profileImage, bannerImage, bio}}), and the admin
 * player-detail DTO proves the game account carries `bannerImage`, `bio`
 * and a `friends` list. The parser below accepts flat AND nested shapes
 * and every field alias seen in the codebase, so whichever server answers,
 * avatar/banner/bio/counts resolve the same way. Fields the backend does
 * not send stay null — never invented.
 */
import { fetchCmoRead, getCmoApiBase } from "@/services/flux-fallback";
import {
  gameAvatarUrl,
  getFluxRecApiBase,
} from "@/services/fluxrec-pairing";

export interface GameFriend {
  accountId: number | null;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isVerified: boolean;
}

export interface PublicGameProfile {
  accountId: number;
  username: string | null;
  displayName: string | null;
  /** Exact in-game profile picture URL, null for the placeholder. */
  avatarUrl: string | null;
  /** In-game profile background/banner URL, null when never set. */
  bannerUrl: string | null;
  bio: string | null;
  level: number | null;
  xp: number | null;
  friendCount: number | null;
  /** Null when the backend does not expose the friend list publicly. */
  friends: GameFriend[] | null;
  roomCount: number | null;
  /** Game-side subscriber count when the backend sends one, else null. */
  subscriberCount: number | null;
  isVerified: boolean | null;
  hasPlus: boolean | null;
  createdAt: string | null;
}

type Rec = Record<string, unknown>;

function isRec(v: unknown): v is Rec {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function str(...values: unknown[]): string | null {
  for (const v of values) {
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return null;
}

function num(...values: unknown[]): number | null {
  for (const v of values) {
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim() && Number.isFinite(Number(v)))
      return Number(v);
  }
  return null;
}

function bool(...values: unknown[]): boolean | null {
  for (const v of values) if (typeof v === "boolean") return v;
  return null;
}

/** Pure parser — exported for unit checks against both wire shapes. */
export function parsePublicGameProfile(
  accountId: number,
  data: unknown
): PublicGameProfile | null {
  if (!isRec(data)) return null;
  const acct: Rec = isRec(data.account)
    ? data.account
    : isRec(data.player)
      ? data.player
      : data;
  const stats: Rec = isRec(data.stats) ? data.stats : data;

  const username = str(acct.username, data.username);
  const level = num(stats.level, acct.level, data.level);
  if (!username && level === null && !str(acct.profileImage)) return null;

  const rawFriends = [data.friends, acct.friends].find(Array.isArray) as
    | unknown[]
    | undefined;
  const friends: GameFriend[] | null = rawFriends
    ? rawFriends.filter(isRec).map((f) => ({
        accountId: num(f.accountId, f.id),
        username: str(f.username) ?? "",
        displayName: str(f.displayName, f.username) ?? "",
        avatarUrl: gameAvatarUrl(str(f.profileImage, f.avatarUrl)),
        isVerified: bool(f.isVerified) ?? false,
      })).filter((f) => f.username)
    : null;

  const rooms = [data.rooms, acct.rooms].find(Array.isArray) as
    | unknown[]
    | undefined;

  return {
    accountId,
    username,
    displayName: str(acct.displayName, data.displayName, username),
    avatarUrl: gameAvatarUrl(
      str(acct.profileImageUrl, acct.profileImage, acct.avatarUrl, data.profileImage)
    ),
    // The game stores the profile background as `bannerImage` (admin
    // player-detail DTO); accept the other spellings defensively. It is
    // an img-worker object key like profileImage, so gameAvatarUrl's
    // placeholder rejection + key encoding apply unchanged.
    bannerUrl: gameAvatarUrl(
      str(
        acct.bannerImageUrl,
        acct.bannerImage,
        acct.bannerUrl,
        acct.profileBanner,
        acct.backgroundImage,
        data.bannerImage,
        data.bannerUrl
      )
    ),
    bio: str(acct.bio, data.bio),
    level,
    xp: num(stats.xp, acct.xp, data.xp),
    friendCount:
      num(stats.friendCount, acct.friendCount, data.friendCount) ??
      (friends ? friends.length : null),
    friends,
    roomCount:
      num(stats.roomCount, acct.roomCount, data.roomCount) ??
      (rooms ? rooms.length : null),
    subscriberCount: num(
      stats.subscriberCount,
      stats.subscribersCount,
      stats.subscribers,
      acct.subscriberCount,
      acct.subscribersCount,
      acct.subscribers,
      data.subscriberCount,
      data.subscribers
    ),
    isVerified: bool(acct.isVerified, data.isVerified),
    hasPlus: bool(acct.hasPlus, data.hasPlus),
    createdAt: str(acct.createdAt, data.createdAt),
  };
}

const cache = new Map<number, Promise<PublicGameProfile | null>>();

/**
 * Fetch (once per account per session) the public game profile.
 * Cloudflare first (CMO's profile/public hardcodes friendCount 0),
 * CMO backup second, bare /account identity for banner/avatar —
 * merging so a stats-only answer still gets its banner/avatar from the
 * identity endpoint and vice versa.
 */
export async function fetchPublicGameProfile(
  accountId: number,
  opts: { includeSubscriberCount?: boolean } = {}
): Promise<PublicGameProfile | null> {
  const baseProfile = await fetchPublicGameProfileBase(accountId);
  if (
    !baseProfile ||
    !opts.includeSubscriberCount ||
    baseProfile.subscriberCount !== null
  )
    return baseProfile;
  // Game subscriber count: player_subscription table, served by the
  // clubs worker on Cloudflare (host not in site config) and mirrored
  // by the CMO backup at the same path. Bare integer or DTO. Only the
  // profile page asks for it — post-author identity heals must not
  // burn an extra request per author.
  try {
    const res = await fetch(
      `${getCmoApiBase()}/subscription/subscriberCount/${accountId}`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (res.ok) {
      const body: unknown = await res.json();
      const n =
        typeof body === "number"
          ? body
          : isRec(body)
            ? num(body.subscriberCount, body.SubscriberCount)
            : null;
      if (n !== null) return { ...baseProfile, subscriberCount: n };
    }
  } catch {
    /* site follower count remains the displayed fallback */
  }
  return baseProfile;
}

function fetchPublicGameProfileBase(
  accountId: number
): Promise<PublicGameProfile | null> {
  let hit = cache.get(accountId);
  if (!hit) {
    hit = (async () => {
      const holder: { best: PublicGameProfile | null } = { best: null };
      const consider = (data: unknown) => {
        const parsed = parsePublicGameProfile(accountId, data);
        if (!parsed) return;
        const best = holder.best;
        if (!best) {
          holder.best = parsed;
          return;
        }
        const merged = { ...parsed };
        for (const k of Object.keys(best) as (keyof PublicGameProfile)[]) {
          if (best[k] !== null && best[k] !== undefined) {
            (merged as Rec)[k] = best[k];
          }
        }
        // Counts: a backup server that hardcodes friendCount 0 (CMO
        // profile/public does) must not mask the real count, and a
        // stale smaller count must not mask a fresher larger one.
        for (const k of ["friendCount", "roomCount", "subscriberCount"] as const) {
          const a = best[k];
          const b = parsed[k];
          merged[k] =
            a === null ? b : b === null ? a : Math.max(a, b);
        }
        if (!merged.friends?.length && parsed.friends?.length)
          merged.friends = parsed.friends;
        holder.best = merged;
      };

      const base = getFluxRecApiBase();
      const urls = [
        base ? `${base}/fluxsocial/profile/public/${accountId}` : null,
        `https://accounts.ripo-ripoteam.workers.dev/account/${accountId}`,
      ].filter(Boolean) as string[];
      for (const url of urls) {
        if (holder.best?.username && holder.best?.level !== null && holder.best?.bannerUrl) break;
        try {
          const res = await fetch(url, {
            signal: AbortSignal.timeout(6000),
          });
          if (res.ok) consider(await res.json());
        } catch {
          /* CMO below */
        }
      }
      if (!holder.best?.username || holder.best?.bannerUrl === null || holder.best?.level === null) {
        const cmo = await fetchCmoRead<unknown>(
          `/fluxsocial/profile/public/${accountId}`,
          { validate: (d) => parsePublicGameProfile(accountId, d) !== null }
        ).catch(() => null);
        consider(cmo);
      }
      return holder.best;
    })();
    cache.set(accountId, hit);
    // A total miss (backend down) must not poison the session cache.
    void hit.then((v) => {
      if (!v && cache.get(accountId) === hit) cache.delete(accountId);
    });
  }
  return hit;
}

const GAME_API = "https://api.ripo-ripoteam.workers.dev";

/**
 * Mirror a site Subscribe / Add Friend into the game graph
 * (POST /api/players/v1/:id/subscribe, /api/relationships/v2/
 * sendfriendrequest?id= — player_subscription + friend graph tables).
 * Best-effort: the website session token may not be accepted by the
 * game api worker, in which case this returns false and the site-side
 * follow (which drives the displayed lists) still stands. Never throws.
 */
export async function mirrorGameSocial(
  action: "subscribe" | "unsubscribe" | "friend-request",
  targetAccountId: number,
  token: string | null
): Promise<boolean> {
  if (!token || !targetAccountId) return false;
  const path =
    action === "friend-request"
      ? `/api/relationships/v2/sendfriendrequest?id=${targetAccountId}`
      : `/api/players/v1/${targetAccountId}/${action}`;
  try {
    const res = await fetch(`${GAME_API}${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(6000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
