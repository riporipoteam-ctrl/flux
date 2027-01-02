import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  query,
  where,
  limit,
  serverTimestamp,
  runTransaction,
  orderBy,
  Timestamp,
  type DocumentData,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import {
  defaultUserSettings,
  type SocialLinks,
  type UserProfile,
  type UserSettings,
} from "@/types";
import { formatUsername } from "@/lib/utils";
import { cleanSocialLinks, stripUndefined } from "@/lib/firestore-safe";
import { COIN_REWARDS } from "@/lib/constants";
import { DEFAULT_AVATARS } from "@/lib/default-avatars";
import { gameAvatarUrl, isDefaultGameProfileImage } from "@/services/fluxrec-pairing";
import {
  fetchGameAccountBio,
  findGameAccountExact,
  type GameAccount,
} from "@/services/game-accounts";
import { resolveVerified } from "@/lib/verified";

const OWNER_EMAILS = ["ripo.ripoteam@gmail.com"];
const DEFAULT_AI_LIMIT = 20;

function isOwnerEmail(email: string) {
  return OWNER_EMAILS.includes(email.toLowerCase().trim());
}

function mapUser(id: string, data: DocumentData): UserProfile {
  const email = data.email ?? "";
  const hasUsername = Boolean(String(data.username || "").trim());
  const onboardingComplete =
    data.onboardingComplete === true ||
    hasUsername ||
    // Older Flux profiles predate the explicit onboardingRequired marker. An
    // existing user document must never be mistaken for a new account after a
    // deploy or a cache miss.
    data.onboardingRequired !== true;
  const owner = isOwnerEmail(email);
  const planTier = data.planTier === "premium" || data.planTier === "basic" ? data.planTier : "free";
  return {
    uid: id,
    email,
    username: data.username ?? "",
    displayName: data.displayName ?? "",
    bio: data.bio ?? "",
    avatarUrl: data.avatarUrl ?? null,
    bannerUrl: data.bannerUrl ?? null,
    website: data.website ?? null,
    socialLinks: data.socialLinks ?? {},
    location: data.location ?? null,
    birthDate: data.birthDate ?? null,
    interests: data.interests ?? [],
    // Fail closed: Business/Premium self-grants and unprovenanced
    // flags on game-linked profiles never render the check. The game
    // flag itself is applied in healGameIdentity.
    isVerified: resolveVerified({
      isVerified: data.isVerified === true,
      verifiedType: data.verifiedType ?? null,
      verifiedSource: data.verifiedSource ?? null,
      accountType: data.accountType ?? null,
      planTier,
      isOwner: owner,
      gameAccountId:
        typeof data.fluxRecAccountId === "number"
          ? data.fluxRecAccountId
          : gameAccountIdFromEmail(email),
    }),
    verifiedType: data.verifiedType ?? null,
    verifiedSource: data.verifiedSource ?? null,
    // Owner email, or an explicit admin flag granted in Firestore. A linked
    // developer game account also unlocks admin UI (see useFluxLink).
    isAdmin: owner || data.isAdmin === true,
    isOwner: owner,
    isPrivate: data.isPrivate ?? false,
    onboardingComplete,
    accountType: data.accountType === "business" ? "business" : "personal",
    businessName: data.businessName ?? null,
    coins: data.coins ?? 0,
    fluxRecAccountId: typeof data.fluxRecAccountId === "number" ? data.fluxRecAccountId : null,
    isJunior: data.isJunior === true,
    setupAvatarComplete: data.setupAvatarComplete === true ? true : data.setupAvatarComplete === false ? false : undefined,
    planTier,
    planExpiresAt: data.planExpiresAt ?? null,
    askAIUsage: {
      used: Number(data.askAIUsage?.used || 0),
      limit: Number(data.askAIUsage?.limit || DEFAULT_AI_LIMIT),
      resetAt: data.askAIUsage?.resetAt ?? null,
    },
    aiAgents: Array.isArray(data.aiAgents) ? data.aiAgents.slice(0, 12) : [],
    lastRewardClaimKey: data.lastRewardClaimKey ?? null,
    followersCount: data.followersCount ?? 0,
    followingCount: data.followingCount ?? 0,
    postsCount: data.postsCount ?? 0,
    likesCount: data.likesCount ?? 0,
    pinnedPostId: data.pinnedPostId ?? null,
    decorations: data.decorations ?? {},
    ownedItemIds: data.ownedItemIds ?? [],
    customBadgeIds: data.customBadgeIds ?? [],
    mutedUserIds: data.mutedUserIds ?? [],
    mood: data.mood ?? null,
    profileAccent: data.profileAccent ?? null,
    moderationStatus: data.moderationStatus ?? "active",
    timeoutUntil: data.timeoutUntil ?? null,
    warnCount: data.warnCount ?? 0,
    accountLinkId: data.accountLinkId ?? null,
    linkedUids: data.linkedUids ?? [],
    settings: { ...defaultUserSettings(), ...(data.settings ?? {}) },
    gameActivity: data.gameActivity ?? null,
    createdAt: data.createdAt ?? null,
    updatedAt: data.updatedAt ?? null,
    lastActiveAt: data.lastActiveAt ?? null,
  };
}


type GameIdentity = {
  username: string;
  displayName: string;
  profileImage?: string | null;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  bio?: string | null;
  isVerified?: boolean | null;
};
const gameIdentityCache = new Map<number, Promise<GameIdentity | null>>();
function fetchGameIdentity(accountId: number) {
  let hit = gameIdentityCache.get(accountId);
  if (!hit) {
    hit = (async (): Promise<GameIdentity | null> => {
      // One parser for every server shape (CMO nested, Cloudflare flat,
      // /account identity) — see game-profile.ts. It also resolves the
      // in-game banner/background and bio, which the old identity fetch
      // dropped, so the profile banner never loaded from the game.
      const { fetchPublicGameProfile } = await import("./game-profile");
      const game = await fetchPublicGameProfile(accountId).catch(() => null);
      if (!game?.username) return null;
      return {
        username: game.username,
        displayName: game.displayName || game.username,
        avatarUrl: game.avatarUrl,
        bannerUrl: game.bannerUrl,
        bio: game.bio,
        isVerified: game.isVerified,
      };
    })();
    gameIdentityCache.set(accountId, hit);
    void hit.then((v) => {
      if (!v && gameIdentityCache.get(accountId) === hit)
        gameIdentityCache.delete(accountId);
    });
  }
  return hit;
}
export function gameAccountIdFromEmail(email?:string|null):number|null{
  const m=/^fluxrec-(\d+)@flux\.sitey\.my$/i.exec(email||""); return m?Number(m[1]):null;
}
/** Site avatar is a placeholder/preset, not a picture the user chose. */
function avatarIsPlaceholder(p: UserProfile): boolean {
  return (
    !p.avatarUrl ||
    p.avatarUrl.startsWith("/avatars/") ||
    isDefaultGameProfileImage(p.avatarUrl)
  );
}
/** Site avatar is a (possibly stale) copy of a game picture. */
function avatarIsGameCopy(p: UserProfile): boolean {
  return Boolean(
    p.avatarUrl && /\.workers\.dev\//.test(p.avatarUrl)
  );
}
/**
 * Game account is identity source of truth for game-linked profiles.
 * Reconcile on EVERY read (cached per session), not only when the doc
 * still carries placeholder identity: a player who changed their
 * in-game picture/banner/bio must see the new one on their profile,
 * in the nav and on their posts — the old placeholder-only check left
 * the stale copy in place forever ("profile picture bugged").
 * A custom site upload (non-game URL) on a non-game-email account is
 * the user's chosen site picture and is kept; site banner/bio likewise
 * win when set, game values fill the gaps.
 */
export async function healGameIdentity(profile: UserProfile): Promise<UserProfile> {
  const gameEmailId = gameAccountIdFromEmail(profile.email);
  const id = gameEmailId ?? profile.fluxRecAccountId ?? null;
  if (!id) return profile;
  const acct = await fetchGameIdentity(id);
  if (!acct?.username) return profile;
  const gameAvatar = acct.avatarUrl ?? gameAvatarUrl(acct.profileImage);
  // A picture the user uploaded on the website is their chosen
  // picture (Edit profile also syncs it into the game); only a
  // placeholder/preset or a stale copy of an older game picture is
  // replaced by the current in-game one.
  const useGameAvatar =
    gameAvatar &&
    (avatarIsPlaceholder(profile) || avatarIsGameCopy(profile));
  return {
    ...profile,
    username:
      gameEmailId !== null || !String(profile.username || "").trim()
        ? acct.username
        : profile.username,
    displayName:
      gameEmailId !== null ||
      !profile.displayName ||
      profile.displayName === `fluxrec-${id}`
        ? acct.displayName || acct.username
        : profile.displayName,
    avatarUrl: useGameAvatar ? gameAvatar : profile.avatarUrl,
    bannerUrl: profile.bannerUrl ?? acct.bannerUrl ?? null,
    bio: profile.bio?.trim() ? profile.bio : acct.bio ?? profile.bio,
    // The game flag alone decides the check for game accounts.
    isVerified: resolveVerified({
      isVerified: profile.isVerified,
      verifiedType: profile.verifiedType,
      verifiedSource: profile.verifiedSource,
      accountType: profile.accountType,
      planTier: profile.planTier,
      isOwner: profile.isOwner,
      gameAccountId: id,
      gameVerified: acct.isVerified ?? null,
    }),
    fluxRecAccountId: id,
    onboardingComplete: true,
  };
}

export async function getUser(uid: string): Promise<UserProfile | null> {
  if (!uid) return null;
  const snap = await getDoc(doc(db, "users", uid));
  if (!snap.exists()) return null;
  return healGameIdentity(mapUser(snap.id, snap.data()));
}

/** Synthetic uid for a game-only account (no Firestore users doc yet).
 * Never a Firebase uid: email stays empty so auth lookups fail closed,
 * and followers/posts counts stay 0 rather than invented numbers. */
export function gameOnlyUid(accountId: number): string {
  return `game:${accountId}`;
}
export function isGameOnlyUid(uid: string): boolean {
  return uid.startsWith("game:");
}

/** Minimal real profile for a game-only account, rendered from game data
 * (username/display/avatar/banner/joined/bio) so search results link to a
 * working profile instead of "not found". Rooms on that profile already
 * resolve by creator username from the game backend. */
export function gameAccountToProfile(account: GameAccount, bio = ""): UserProfile {
  const created = account.createdAt ? new Date(account.createdAt) : null;
  return {
    ...mapUser(gameOnlyUid(account.accountId), {}),
    username: account.username,
    displayName: account.displayName || account.username,
    bio,
    avatarUrl: gameAvatarUrl(account.profileImage),
    bannerUrl: gameAvatarUrl(account.bannerImage),
    isVerified: account.isDeveloper === true || account.isModerator === true,
    verifiedType: account.isDeveloper ? "flux" : null,
    isAdmin: account.isDeveloper === true,
    fluxRecAccountId: account.accountId,
    isJunior: account.isJunior === true,
    onboardingComplete: true,
    createdAt:
      created && !Number.isNaN(created.getTime()) ? Timestamp.fromDate(created) : null,
  };
}

/**
 * Social profiles whose reserved username starts with the prefix, via the
 * usernames collection (doc id = lowercase username). This is the partial
 * match that keeps working past the 200-doc users scan window: a profile
 * at position 500 still resolves for "Ripo" as long as it reserved its
 * username. Public-read, works signed out.
 */
export async function searchSocialProfilesByUsernamePrefix(
  prefix: string,
  max = 20
): Promise<UserProfile[]> {
  const lower = formatUsername(prefix);
  if (!/^[a-z0-9_]{2,20}$/.test(lower)) return [];
  const snap = await getDocs(
    query(
      collection(db, "usernames"),
      where(documentId(), ">=", lower),
      where(documentId(), "<", `${lower}\uf8ff`),
      limit(Math.max(1, Math.min(30, max)))
    )
  ).catch(() => null);
  if (!snap || snap.empty) return [];
  const uids = [
    ...new Set(
      snap.docs
        .map((d) => d.data()?.uid)
        .filter((uid): uid is string => typeof uid === "string" && Boolean(uid))
    ),
  ];
  const profiles = await Promise.all(
    uids.map(async (uid) => {
      const userSnap = await getDoc(doc(db, "users", uid)).catch(() => null);
      return userSnap?.exists() ? mapUser(userSnap.id, userSnap.data()) : null;
    })
  );
  return profiles.filter((p): p is UserProfile => Boolean(p?.username));
}

export async function getUserByUsername(username: string): Promise<UserProfile | null> {
  const uname = formatUsername(username);
  if (!uname) return null; // empty segment = invalid Firestore doc ref
  // Usernames keep their original case on the profile; the
  // reservation collection is keyed lowercase. Reservation lookup and
  // the exact-case query run together instead of one after the other.
  const [reservation, exactSnap] = await Promise.all([
    getDoc(doc(db, "usernames", uname)).catch(() => null),
    getDocs(
      query(collection(db, "users"), where("username", "==", username.trim()), limit(1))
    ).catch(() => null),
  ]);
  const reservedUid = reservation?.exists() ? reservation.data()?.uid : null;
  if (typeof reservedUid === "string" && reservedUid) {
    const userSnap = await getDoc(doc(db, "users", reservedUid));
    if (userSnap.exists())
      return healGameIdentity(mapUser(userSnap.id, userSnap.data()));
  }
  let snap = exactSnap;
  if ((!snap || snap.empty) && username.trim() !== uname) {
    snap = await getDocs(
      query(collection(db, "users"), where("username", "==", uname), limit(1))
    );
  }
  if (snap && !snap.empty) {
    const d = snap.docs[0];
    return healGameIdentity(mapUser(d.id, d.data()));
  }
  // No social profile: a game-only account still has a real profile,
  // rendered from game data. Exact username only — never guess a prefix.
  const gameAccount = await findGameAccountExact(username).catch(() => null);
  if (!gameAccount) return null;
  const bio = await fetchGameAccountBio(gameAccount.accountId).catch(() => "");
  return gameAccountToProfile(gameAccount, bio);
}

export async function ensureUserDocument(
  uid: string,
  email: string,
  displayName?: string | null,
  avatarUrl?: string | null
): Promise<UserProfile> {
  const ref = doc(db, "users", uid);
  const owner = isOwnerEmail(email || "");

  // Authenticated profile state controls routing, so it must be verified from
  // Firestore's server before Flux decides that onboarding is required. A
  // local Firestore cache can legitimately contain the pre-onboarding version
  // of a document for a while after the server document has been completed.
  let existing;
  let serverVerified = true;
  try {
    existing = await getDocFromServer(ref);
  } catch {
    serverVerified = false;
    existing = await getDoc(ref);
    if (!existing.exists()) {
      throw new Error("Flux could not reach your profile. Check your connection and try again.");
    }
  }

  if (existing.exists()) {
    const data = existing.data() || {};
    const hasUsername = Boolean(String(data.username || "").trim());

    // Never let an unverified, locally cached pre-onboarding document become
    // navigation truth. Showing a retry screen is safer than resetting an
    // existing account's setup state when Firestore is temporarily offline.
    if (!serverVerified && data.onboardingComplete !== true && !hasUsername) {
      throw new Error("Flux could not verify your profile with the server. Your account is safe; retry the connection.");
    }

    const repair: Record<string, unknown> = {};
    if (owner) {
      if (!data.isAdmin || !data.isOwner) {
        repair.isAdmin = true;
        repair.isOwner = true;
        repair.isVerified = true;
        repair.verifiedType = "flux";
        repair.verifiedSource = "owner";
      }
    }
    // Game-account profiles (fluxrec-{id}@flux.sitey.my) must self-heal on
    // refresh: if the sign-in sync ever missed, username stayed empty and
    // the UI fell back to "@flux" until the next logout/login. Recover the
    // real game username from the public accounts endpoint and repair.
    const gameMatch = /^fluxrec-(\d+)@flux\.sitey\.my$/i.exec(email || String(data.email || ""));
    if (gameMatch && (!hasUsername || data.displayName === `fluxrec-${gameMatch[1]}` || !data.avatarUrl || String(data.avatarUrl).startsWith("/avatars/"))) {
      try {
        const acct = await fetchGameIdentity(Number(gameMatch[1]));
        if (acct?.username) {
          repair.username = acct.username;
          repair.displayName = acct.displayName || acct.username;
          const avatarUrl = acct.avatarUrl ?? gameAvatarUrl(acct.profileImage);
          if (avatarUrl) repair.avatarUrl = avatarUrl;
          if (!data.bannerUrl && acct.bannerUrl) repair.bannerUrl = acct.bannerUrl;
          if (!String(data.bio || "").trim() && acct.bio) repair.bio = acct.bio;
          repair.fluxRecAccountId = Number(gameMatch[1]);
          repair.onboardingComplete = true;
          try {
            await setDoc(
              doc(db, "usernames", acct.username.toLowerCase()),
              { uid },
              { merge: true }
            );
          } catch { /* best effort */ }
        }
      } catch { /* offline: cache merge in auth-context covers the paint */ }
    }
    if (data.onboardingComplete !== true && (hasUsername || data.onboardingRequired !== true)) {
      repair.onboardingComplete = true;
    }
    if (!data.planTier) repair.planTier = "free";
    if (!data.askAIUsage) {
      repair.askAIUsage = { used: 0, limit: DEFAULT_AI_LIMIT, resetAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) };
    }
    if (!Array.isArray(data.aiAgents)) repair.aiAgents = [];
    if (Object.keys(repair).length) {
      try {
        await updateDoc(ref, { ...repair, updatedAt: serverTimestamp() });
      } catch (error) {
        console.warn("Could not repair legacy user profile", error);
      }
    }
    return mapUser(existing.id, { ...data, ...repair });
  }

  // A definitive server response that the document does not exist means this
  // really is a new Firebase account and it is safe to create onboarding state.
  const payload = stripUndefined({
    uid,
    email: email || "",
    username: "",
    displayName: displayName || email.split("@")[0] || "Flux User",
    bio: "",
    avatarUrl: avatarUrl || DEFAULT_AVATARS[0].src,
    bannerUrl: null,
    website: null,
    socialLinks: {},
    location: null,
    birthDate: null,
    interests: [] as string[],
    isVerified: owner,
    verifiedType: owner ? "flux" : null,
    verifiedSource: owner ? "owner" : null,
    isAdmin: owner,
    isOwner: owner,
    isPrivate: false,
    onboardingComplete: false,
    onboardingRequired: true,
    accountType: "personal",
    businessName: null,
    coins: COIN_REWARDS.welcomeBonus,
    planTier: "free",
    planExpiresAt: null,
    askAIUsage: {
      used: 0,
      limit: DEFAULT_AI_LIMIT,
      resetAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
    aiAgents: [],
    lastRewardClaimKey: null,
    followersCount: 0,
    followingCount: 0,
    postsCount: 0,
    likesCount: 0,
    pinnedPostId: null,
    decorations: {},
    ownedItemIds: [] as string[],
    customBadgeIds: [] as string[],
    mutedUserIds: [] as string[],
    mood: null,
    profileAccent: "#0f1419",
    moderationStatus: "active",
    timeoutUntil: null,
    warnCount: 0,
    accountLinkId: null,
    linkedUids: [] as string[],
    settings: defaultUserSettings(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastActiveAt: serverTimestamp(),
  });

  await setDoc(ref, payload, { merge: true });
  return mapUser(uid, payload as DocumentData);
}

export async function isUsernameAvailable(username: string): Promise<boolean> {
  const uname = formatUsername(username);
  if (!uname || uname.length < 3) return false;
  if (!/^[a-z0-9_]+$/.test(uname)) return false;
  const snap = await getDoc(doc(db, "usernames", uname));
  return !snap.exists();
}

export async function claimUsername(uid: string, username: string): Promise<void> {
  const uname = formatUsername(username);
  if (!/^[a-z0-9_]{3,20}$/.test(uname)) {
    throw new Error("Username must be 3–20 characters (letters, numbers, _)");
  }

  await runTransaction(db, async (tx) => {
    const nameRef = doc(db, "usernames", uname);
    const nameSnap = await tx.get(nameRef);
    if (nameSnap.exists() && nameSnap.data()?.uid !== uid) throw new Error("Username is already taken");

    const userRef = doc(db, "users", uid);
    const userSnap = await tx.get(userRef);
    const oldUsername = (userSnap.data()?.username as string) || "";
    if (oldUsername && formatUsername(oldUsername) !== uname)
      tx.delete(doc(db, "usernames", formatUsername(oldUsername)));
    if (!nameSnap.exists()) tx.set(nameRef, { uid });
    tx.update(userRef, { username: uname, updatedAt: serverTimestamp() });
  });
}

export async function updateUserProfile(
  uid: string,
  data: Partial<{
    displayName: string;
    bio: string;
    avatarUrl: string | null;
    bannerUrl: string | null;
    website: string | null;
    socialLinks: SocialLinks;
    location: string | null;
    interests: string[];
    onboardingComplete: boolean;
    onboardingRequired: boolean;
    setupAvatarComplete: boolean;
    settings: Partial<UserSettings>;
    pinnedPostId: string | null;
    mood: string | null;
    profileAccent: string | null;
    accountType: "personal" | "business";
    businessName: string | null;
    decorations: UserProfile["decorations"];
    ownedItemIds: string[];
    isPrivate: boolean;
    isVerified: boolean;
    verifiedType: UserProfile["verifiedType"];
    verifiedSource: string | null;
    planTier: UserProfile["planTier"];
    planExpiresAt: UserProfile["planExpiresAt"];
    askAIUsage: UserProfile["askAIUsage"];
    aiAgents: UserProfile["aiAgents"];
    lastRewardClaimKey: string | null;
  }>
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };

  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    if (key === "socialLinks" && value && typeof value === "object") {
      payload.socialLinks = cleanSocialLinks(value as SocialLinks);
      continue;
    }
    if (key === "settings") continue;
    payload[key] = value;
  }

  if (data.settings) {
    const current = await getUser(uid);
    payload.settings = stripUndefined({
      ...defaultUserSettings(),
      ...(current?.settings ?? {}),
      ...data.settings,
      notifications: {
        ...defaultUserSettings().notifications,
        ...(current?.settings?.notifications ?? {}),
        ...(data.settings.notifications ?? {}),
      },
      privacy: {
        ...defaultUserSettings().privacy,
        ...(current?.settings?.privacy ?? {}),
        ...(data.settings.privacy ?? {}),
      },
    });
  }

  // A cleared avatar stays cleared (initials/game picture render); the
  // old preset substitution silently replaced the in-game picture.
  if (payload.avatarUrl === "") payload.avatarUrl = null;
  await updateDoc(doc(db, "users", uid), stripUndefined(payload));
}

export async function touchUserPresence(uid: string): Promise<void> {
  await updateDoc(doc(db, "users", uid), { lastActiveAt: serverTimestamp() });
}

export async function completeOnboarding(
  uid: string,
  data: {
    username: string;
    displayName: string;
    bio: string;
    avatarUrl: string | null;
    bannerUrl: string | null;
    interests: string[];
  }
): Promise<void> {
  await claimUsername(uid, data.username);
  await updateUserProfile(uid, {
    displayName: data.displayName,
    bio: data.bio || "",
    avatarUrl: data.avatarUrl || DEFAULT_AVATARS[0].src,
    bannerUrl: data.bannerUrl ?? null,
    interests: data.interests || [],
    onboardingComplete: true,
    setupAvatarComplete: true,
    onboardingRequired: false,
  });
}

export async function getSuggestedUsers(excludeUid: string, max = 8): Promise<UserProfile[]> {
  try {
    const q = query(collection(db, "users"), where("onboardingComplete", "==", true), orderBy("followersCount", "desc"), limit(max + 5));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapUser(d.id, d.data())).filter((u) => u.uid !== excludeUid).slice(0, max);
  } catch {
    const snap = await getDocs(query(collection(db, "users"), where("onboardingComplete", "==", true), limit(max + 5)));
    return snap.docs.map((d) => mapUser(d.id, d.data())).filter((u) => u.uid !== excludeUid).slice(0, max);
  }
}

export async function searchUsers(term: string, max = 20): Promise<UserProfile[]> {
  const t = formatUsername(term);
  if (!t && !term.trim()) return [];
  const lower = term.trim().toLowerCase().replace(/^@/, "");
  // Stored usernames keep game case, so matching must be
  // case-insensitive on BOTH sides — the old `u.username.includes(t)`
  // never matched a capitalised username, which is why signed-out
  // People search returned empty. users/usernames are
  // public-read in firestore.rules, so this works signed out.
  const [snap, exact, prefixProfiles] = await Promise.all([
    // No onboardingComplete filter: game-linked profiles may not carry
    // that field (mapUser treats them as complete), and the equality
    // query silently excluded them from search.
    getDocs(query(collection(db, "users"), limit(200))),
    // Exact username reservation resolves even if the profile is past
    // the scan window above.
    getUserByUsername(term.trim()).catch(() => null),
    // Username-prefix reservations resolve partial matches past the
    // 200-doc scan window too ("Ripo" -> Ripo6000 at any position).
    searchSocialProfilesByUsernamePrefix(term.trim(), max).catch(
      () => [] as UserProfile[]
    ),
  ]);
  const byUid = new Map<string, UserProfile>();
  for (const profile of [
    ...snap.docs.map((d) => mapUser(d.id, d.data())),
    ...prefixProfiles,
  ]) {
    if (profile.username && !byUid.has(profile.uid)) byUid.set(profile.uid, profile);
  }
  const matches = [...byUid.values()].filter(
    (u) =>
      u.username.toLowerCase().includes(lower) ||
      u.displayName.toLowerCase().includes(lower)
  );
  const ranked = matches.sort((a, b) => {
    const score = (u: UserProfile) =>
      u.username.toLowerCase() === lower
        ? 0
        : u.username.toLowerCase().startsWith(lower)
          ? 1
          : u.displayName.toLowerCase().startsWith(lower)
            ? 2
            : 3;
    return score(a) - score(b) || b.followersCount - a.followersCount;
  });
  // searchUsers feeds message/gift/shop pickers that need a real social
  // uid, so a game-only exact match is excluded here; People search
  // (flux-search) merges game accounts explicitly with honest labelling.
  const socialExact = exact && !isGameOnlyUid(exact.uid) ? exact : null;
  const out = socialExact
    ? [socialExact, ...ranked.filter((u) => u.uid !== socialExact.uid)]
    : ranked;
  return Promise.all(out.slice(0, max).map((u) => healGameIdentity(u)));
}

export async function muteUser(uid: string, targetId: string): Promise<void> {
  const user = await getUser(uid);
  if (!user) return;
  const muted = new Set(user.mutedUserIds || []);
  muted.add(targetId);
  await updateDoc(doc(db, "users", uid), stripUndefined({ mutedUserIds: [...muted], updatedAt: serverTimestamp() }));
}

export async function blockUser(blockerId: string, blockedId: string): Promise<void> {
  if (blockerId === blockedId) return;
  const id = `${blockerId}_${blockedId}`;
  await setDoc(doc(db, "blocks", id), stripUndefined({ blockerId, blockedId, createdAt: serverTimestamp() }));
  try {
    const { unfollowUser } = await import("./follows");
    await unfollowUser(blockerId, blockedId);
    await unfollowUser(blockedId, blockerId);
  } catch {
    /* ignore */
  }
}

export async function isBlocked(a: string, b: string): Promise<boolean> {
  const snap1 = await getDoc(doc(db, "blocks", `${a}_${b}`));
  const snap2 = await getDoc(doc(db, "blocks", `${b}_${a}`));
  return snap1.exists() || snap2.exists();
}

/**
 * Batch-load profiles by uid WITHOUT the per-user game-identity heal.
 * List surfaces (search results, conversation rows) paint from the
 * stored profile immediately; the full heal still runs on the
 * profile page itself. Verified state still fails closed via mapUser.
 */
export async function getUsersByIds(
  uids: string[]
): Promise<Map<string, UserProfile>> {
  const unique = [...new Set(uids.filter(Boolean))];
  const snaps = await Promise.all(
    unique.map((uid) => getDoc(doc(db, "users", uid)).catch(() => null))
  );
  const out = new Map<string, UserProfile>();
  snaps.forEach((snap, i) => {
    if (snap?.exists()) out.set(unique[i], mapUser(snap.id, snap.data()));
  });
  return out;
}
