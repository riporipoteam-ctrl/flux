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
 * The Cloudflare profile and the bare /account identity are fetched
 * IN PARALLEL (they used to run one after the other, each with a 6s
 * timeout, so a slow backend blocked profile/feed paint for up to
 * ~18s with the CMO fallback). CMO is only asked when the parallel
 * pair is incomplete. A 2-minute session cache paints repeat visits
 * instantly while a refresh runs behind it.
 */
const GAME_PROFILE_TIMEOUT_MS = 2500;
const SESSION_CACHE_MS = 2 * 60_000;

function readSessionCache(accountId: number): PublicGameProfile | null {
  try {
    const raw = sessionStorage.getItem(`flux-game-profile-${accountId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at: number; profile: PublicGameProfile };
    return Date.now() - parsed.at < SESSION_CACHE_MS ? parsed.profile : null;
  } catch {
    return null;
  }
}

function writeSessionCache(profile: PublicGameProfile): void {
  try {
    sessionStorage.setItem(
      `flux-game-profile-${profile.accountId}`,
      JSON.stringify({ at: Date.now(), profile })
    );
  } catch {
    /* private browsing */
  }
}

export async function fetchPublicGameProfile(
  accountId: number,
  opts: { includeSubscriberCount?: boolean } = {}
): Promise<PublicGameProfile | null> {
  const subscriberPromise = opts.includeSubscriberCount
    ? fetchSubscriberCount(accountId)
    : Promise.resolve(null);
  const baseProfile = await fetchPublicGameProfileBase(accountId);
  if (!baseProfile) return baseProfile;
  if (baseProfile.subscriberCount !== null) return baseProfile;
  const n = await subscriberPromise;
  return n !== null ? { ...baseProfile, subscriberCount: n } : baseProfile;
}

async function fetchSubscriberCount(accountId: number): Promise<number | null> {
  // Game subscriber count: player_subscription table, mirrored by the
  // CMO backup. Bare integer or DTO. Only the profile page asks for
  // it — post-author identity heals must not burn a request per author.
  try {
    const res = await fetch(
      `${getCmoApiBase()}/subscription/subscriberCount/${accountId}`,
      { signal: AbortSignal.timeout(GAME_PROFILE_TIMEOUT_MS) }
    );
    if (!res.ok) return null;
    const body: unknown = await res.json();
    return typeof body === "number"
      ? body
      : isRec(body)
        ? num(body.subscriberCount, body.SubscriberCount)
        : null;
  } catch {
    return null;
  }
}

function fetchPublicGameProfileBase(
  accountId: number
): Promise<PublicGameProfile | null> {
  let hit = cache.get(accountId);
  if (!hit) {
    const sessionHit = readSessionCache(accountId);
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
      // Parallel, priority-ordered merge: profile/public first.
      const bodies = await Promise.all(
        urls.map(async (url) => {
          try {
            const res = await fetch(url, {
              signal: AbortSignal.timeout(GAME_PROFILE_TIMEOUT_MS),
            });
            return res.ok ? await res.json().catch(() => null) : null;
          } catch {
            return null;
          }
        })
      );
      for (const body of bodies) consider(body);
      if (!holder.best?.username || holder.best?.bannerUrl === null || holder.best?.level === null) {
        const cmo = await fetchCmoRead<unknown>(
          `/fluxsocial/profile/public/${accountId}`,
          { validate: (d) => parsePublicGameProfile(accountId, d) !== null }
        ).catch(() => null);
        consider(cmo);
      }
      const result = holder.best ?? sessionHit;
      if (result) writeSessionCache(result);
      return result;
    })();
    cache.set(accountId, hit);
    // A total miss (backend down) must not poison the session cache.
    void hit.then((v) => {
      if (!v && cache.get(accountId) === hit) cache.delete(accountId);
    });
    // Paint from the session cache immediately; the fetch above
    // refreshes the cache for the next paint.
    if (sessionHit) return Promise.resolve(sessionHit);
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
