import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  type DocumentData,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { clubPath, postPath, profilePath } from "@/lib/routes";
import {
  getUser,
  getUserByUsername,
  getUsersByIds,
  isGameOnlyUid,
  searchSocialProfilesByUsernamePrefix,
} from "@/services/users";
import type { UserProfile } from "@/types";
import {
  gameAccountAvatarUrl,
  scoreGameAccount,
  searchGameAccounts,
  type GameAccount,
} from "@/services/game-accounts";
import { listClubs, type GameClub } from "@/services/game-clubs";

export type FluxSearchKind = "person" | "group" | "post";
export type FluxSearchCardType = "user" | "group" | "post";

export interface FluxSearchResult {
  id: string;
  kind: FluxSearchKind;
  type: FluxSearchCardType;
  title: string;
  subtitle: string;
  description: string;
  imageUrl: string | null;
  href: string;
  score: number;
  meta?: string;
  /** Set for people who exist as a Flux Rec game account. */
  gameAccountId?: number;
  /** "game" = game-only account, no Flux social profile doc yet. */
  source?: "social" | "game";
}

function normalize(value: unknown): string {
  return String(value || "").toLocaleLowerCase().trim();
}

function tokens(value: string): string[] {
  return normalize(value)
    .replace(/[^\p{L}\p{N}_#@-]+/gu, " ")
    .split(/\s+/)
    .filter((item) => item.length > 1)
    .slice(0, 10);
}

function scoreText(queryText: string, fields: Array<unknown>): number {
  const clean = normalize(queryText).replace(/^@/, "");
  const queryTokens = tokens(clean);
  const text = fields.map(normalize).join(" ");
  if (!clean || !text) return 0;

  let score = 0;
  if (text === clean) score += 160;
  if (text.startsWith(clean)) score += 90;
  if (text.includes(clean)) score += 55;
  for (const token of queryTokens) {
    if (text.includes(token)) score += 18;
    if (text.split(/\s+/).some((word) => word.startsWith(token))) score += 9;
  }
  return score;
}

function mapPeople(docs: Array<{ id: string; data: () => DocumentData }>, queryText: string): FluxSearchResult[] {
  return docs
    .map((item) => {
      const data = item.data();
      const score = scoreText(queryText, [data.username, data.displayName, data.businessName, data.bio, data.location, ...(data.interests || [])]);
      return {
        id: item.id,
        kind: "person" as const,
        type: "user" as const,
        title: String(data.displayName || data.username || "Flux user"),
        subtitle: `@${String(data.username || "user")}`,
        description: String(data.bio || data.businessName || "Flux member").slice(0, 180),
        imageUrl: data.avatarUrl || null,
        href: profilePath(data.username),
        score,
        meta: `${Number(data.followersCount || 0)} followers`,
        gameAccountId:
          typeof data.fluxRecAccountId === "number" ? data.fluxRecAccountId : undefined,
        source: "social" as const,
      };
    })
    .filter((item) => item.score > 0 && item.subtitle !== "@user");
}

function mapClubs(clubs: GameClub[], queryText: string): FluxSearchResult[] {
  return clubs
    .map((club) => {
      const score = scoreText(queryText, [club.Name, club.Category, club.Description]);
      return {
        id: String(club.ClubId),
        kind: "group" as const,
        type: "group" as const,
        title: club.Name || "Flux club",
        subtitle: club.Visibility === 0 ? "Private club" : "Public club",
        description: String(club.Description || "Club in Flux Rec").slice(0, 180),
        imageUrl: club.imageUrl,
        href: clubPath(club.ClubId),
        score: Math.max(score, 40),
        meta: `${club.MemberCount} members`,
      };
    })
    .filter((item) => item.score > 0);
}

async function mapPosts(
  docs: Array<{ id: string; data: () => DocumentData }>,
  queryText: string
): Promise<FluxSearchResult[]> {
  const candidates = docs
    .map((item) => ({ id: item.id, data: item.data() }))
    .filter(({ data }) => !data.isDeleted && !data.isDraft && (!data.visibility || data.visibility === "public"))
    .map(({ id, data }) => ({
      id,
      data,
      score: scoreText(queryText, [data.text, ...(data.hashtags || []), ...(data.mentions || [])]),
    }))
    .filter((item) => item.score > 0)
    .slice(0, 18);

  const authorIds = [...new Set(candidates.map((item) => String(item.data.authorId || "")).filter(Boolean))];
  const authorMap = await getUsersByIds(authorIds).catch(
    () => new Map()
  );

  return candidates.map(({ id, data, score }) => {
    const author = authorMap.get(String(data.authorId || ""));
    const media = Array.isArray(data.media) ? data.media[0] : null;
    return {
      id,
      kind: "post" as const,
      type: "post" as const,
      title: author?.displayName || "Flux post",
      subtitle: `@${author?.username || "user"}`,
      description: String(data.text || "Post on Flux").slice(0, 240),
      imageUrl: media?.thumbUrl || media?.url || author?.avatarUrl || null,
      href: postPath(id),
      score,
      meta: `${Number(data.likesCount || 0)} likes · ${Number(data.viewsCount || 0)} views`,
    };
  });
}

function socialProfileResult(profile: UserProfile, score: number): FluxSearchResult {
  const gameOnly = isGameOnlyUid(profile.uid);
  return {
    id: profile.uid,
    kind: "person",
    type: "user",
    title: profile.displayName || profile.username,
    subtitle: `@${profile.username}`,
    description: (profile.bio || (gameOnly ? "Flux Rec account" : "Flux member")).slice(0, 180),
    imageUrl: profile.avatarUrl || null,
    href: profilePath(profile.username),
    score,
    meta: gameOnly
      ? "Flux Rec player"
      : `${profile.followersCount || 0} followers`,
    gameAccountId: profile.fluxRecAccountId ?? undefined,
    source: gameOnly ? "game" : "social",
  };
}

/**
 * Merge social people with game accounts, deduped by username
 * (case-insensitive). A linked player appears once — the social row wins
 * (real followers/bio) and borrows the game avatar when it has none.
 * Game-only accounts appear labelled as Flux Rec players and link to the
 * game-data profile. Pure: unit-tested for exact/partial/nonsense.
 */
export function mergePeopleResults(
  queryText: string,
  social: FluxSearchResult[],
  gameAccounts: GameAccount[]
): FluxSearchResult[] {
  const byUsername = new Map<string, FluxSearchResult>();
  for (const person of social) {
    const key = person.subtitle.replace(/^@/, "").toLowerCase();
    if (!key || key === "user") continue;
    const existing = byUsername.get(key);
    if (!existing || person.score > existing.score) byUsername.set(key, person);
  }
  for (const account of gameAccounts) {
    const score = scoreGameAccount(queryText, account);
    if (score <= 0) continue;
    const key = account.username.toLowerCase();
    const existing = byUsername.get(key);
    if (existing) {
      byUsername.set(key, {
        ...existing,
        score: Math.max(existing.score, score),
        imageUrl: existing.imageUrl || gameAccountAvatarUrl(account),
        gameAccountId: existing.gameAccountId ?? account.accountId,
      });
    } else {
      byUsername.set(key, {
        id: `game:${account.accountId}`,
        kind: "person",
        type: "user",
        title: account.displayName || account.username,
        subtitle: `@${account.username}`,
        description: "Flux Rec account",
        imageUrl: gameAccountAvatarUrl(account),
        href: profilePath(account.username),
        score,
        meta: "Flux Rec player",
        gameAccountId: account.accountId,
        source: "game",
      });
    }
  }
  return [...byUsername.values()].sort(
    (a, b) => b.score - a.score || a.subtitle.localeCompare(b.subtitle)
  );
}

export interface FluxSearchOutcome {
  results: FluxSearchResult[];
  /** False only when the game-account search could not reach Cloudflare
   * or the CMO backup — empty people results then mean "unknown", and
   * the UI must not claim "no matches". */
  gameReachable: boolean;
}

export async function searchFluxWithStatus(
  queryText: string,
  options: { kinds?: FluxSearchKind[]; max?: number } = {}
): Promise<FluxSearchOutcome> {
  const clean = queryText.trim().replace(/^(search|find|look up)\s+(flux\s+)?/i, "").trim();
  if (clean.length < 2) return { results: [], gameReachable: true };
  const kinds = options.kinds || ["person", "group", "post"];
  const max = Math.min(30, Math.max(1, options.max || 18));
  const wantPeople = kinds.includes("person");

  const [peopleSnap, groupsSnap, postsSnap, exact, prefixProfiles, game] =
    await Promise.all([
      wantPeople
        ? // No onboardingComplete filter: game-linked profiles may not
          // carry that field and were silently excluded from People
          // search (signed-out "Ripo" returned empty). users is
          // public-read in firestore.rules. This scan covers substring /
          // display-name matches among the first 200 profiles.
          getDocs(query(collection(db, "users"), limit(200))).catch(() => null)
        : Promise.resolve(null),
      // Clubs are the in-game clubs (game backend search), never the
      // old Firestore groups.
      kinds.includes("group")
        ? listClubs({ query: clean, count: 30 })
            .then((r) => r.clubs)
            .catch(() => [] as GameClub[])
        : Promise.resolve([] as GameClub[]),
      kinds.includes("post")
        ? getDocs(query(collection(db, "posts"), orderBy("createdAt", "desc"), limit(160))).catch(() => null)
        : Promise.resolve(null),
      // Exact username (social reservation, else game account) resolves
      // even past the 200-doc scan window, signed out.
      wantPeople
        ? getUserByUsername(clean.replace(/^@/, "")).catch(() => null)
        : Promise.resolve(null),
      // Username-prefix reservations: partial social matches past 200.
      wantPeople
        ? searchSocialProfilesByUsernamePrefix(clean, 20).catch(
            () => [] as UserProfile[]
          )
        : Promise.resolve([] as UserProfile[]),
      // Game accounts: the only source for game-only players, and the
      // authoritative username-prefix list (cap 20 server-side).
      wantPeople
        ? searchGameAccounts(clean).catch(() => ({
            accounts: [] as GameAccount[],
            reachable: false,
          }))
        : Promise.resolve({ accounts: [] as GameAccount[], reachable: true }),
    ]);

  const socialPeople: FluxSearchResult[] = peopleSnap
    ? mapPeople(peopleSnap.docs, clean)
    : [];
  for (const profile of prefixProfiles) {
    socialPeople.push(
      socialProfileResult(
        profile,
        Math.max(850, scoreText(clean, [profile.username, profile.displayName]))
      )
    );
  }
  if (exact) socialPeople.push(socialProfileResult(exact, 1000));
  const people = wantPeople
    ? mergePeopleResults(clean, socialPeople, game.accounts)
    : [];
  const groups = mapClubs(groupsSnap ?? [], clean);
  const posts = postsSnap ? await mapPosts(postsSnap.docs, clean) : [];

  return {
    results: [...people, ...groups, ...posts]
      .sort((a, b) => b.score - a.score)
      .slice(0, max),
    gameReachable: game.reachable,
  };
}

export async function searchFlux(
  queryText: string,
  options: { kinds?: FluxSearchKind[]; max?: number } = {}
): Promise<FluxSearchResult[]> {
  return (await searchFluxWithStatus(queryText, options)).results;
}

type PeopleScan = Awaited<ReturnType<typeof loadPeopleScan>>;
let peopleScanCache: { at: number; promise: Promise<PeopleScan> } | null = null;
async function loadPeopleScan() {
  return getDocs(query(collection(db, "users"), limit(200))).catch(() => null);
}
function peopleScan(): Promise<PeopleScan> {
  if (peopleScanCache && Date.now() - peopleScanCache.at < 60_000) {
    return peopleScanCache.promise;
  }
  const promise = loadPeopleScan();
  peopleScanCache = { at: Date.now(), promise };
  return promise;
}
