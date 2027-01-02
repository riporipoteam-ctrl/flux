/**
 * Game Clubs client — the in-game clubs, synced.
 *
 * Talks to the accounts worker's /fluxsocial/clubs/* endpoints (website
 * session token, same one pairing stores). Those endpoints read/write the
 * exact club/club_member/club_announcement tables the game uses, so:
 *  - a club created here appears in Flux Rec with you as Creator,
 *  - joining/leaving/roles/announcements here are the game's, live,
 *  - clubs created in game list here.
 * There is no Firestore fallback and no seeded club: if the backend is
 * unreachable the page says so instead of showing a fake community.
 */

import {
  getFluxRecApiBase,
  readStoredFluxToken,
} from "@/services/fluxrec-pairing";
import { assertContentAllowed } from "@/lib/automod";
import { assertGalleryImageAllowed } from "@/lib/image-guard";

/** ClubMembershipType — exact game tiers. */
export const ClubRole = {
  Banned: -1,
  None: 0,
  PendingRequested: 1,
  PendingInvited: 2,
  PendingDenied: 3,
  Member: 10,
  Moderator: 20,
  Coowner: 30,
  Creator: 100,
} as const;

export function clubRoleLabel(type: number): string {
  switch (type) {
    case ClubRole.Creator:
      return "Creator";
    case ClubRole.Coowner:
      return "Co-owner";
    case ClubRole.Moderator:
      return "Moderator";
    case ClubRole.Member:
      return "Member";
    case ClubRole.PendingRequested:
      return "Requested";
    case ClubRole.PendingInvited:
      return "Invited";
    case ClubRole.PendingDenied:
      return "Denied";
    case ClubRole.Banned:
      return "Banned";
    default:
      return "";
  }
}

export interface ClubAccount {
  accountId: number;
  username: string;
  displayName: string;
  profileImageUrl: string | null;
  isVerified?: boolean;
}

export interface GameClub {
  ClubId: number;
  Name: string;
  Description: string;
  Category: string;
  /** 0 Private, 1 Public */
  Visibility: number;
  /** 0 Open, 1 InviteOnly, 2 AskToJoin */
  Joinability: number;
  AllowJuniors: boolean;
  MainImageName: string;
  ClubhouseRoomId: number | null;
  CreatorAccountId: number;
  MinLevel: number;
  MemberCount: number;
  imageUrl: string | null;
  owner: ClubAccount | null;
  myMembershipType: number;
}

export interface ClubMember {
  accountId: number;
  membershipType: number;
  joinedAt: string | null;
  account: ClubAccount | null;
}

export interface ClubAnnouncement {
  announcementId: number;
  title: string;
  body: string;
  imageUrl: string | null;
  createdAt: string | null;
  author: ClubAccount | null;
}

export interface ClubEvent {
  playerEventId: number;
  name: string;
  description: string;
  startTime: string;
  endTime: string;
  roomId: number;
  imageUrl: string | null;
  attendeeCount: number;
}

export interface ClubDetail {
  club: GameClub;
  customTags: string[];
  gallery: Array<{ imageName: string; imageUrl: string | null }>;
  myMembershipType: number;
  me: number | null;
}

export const CLUB_CATEGORIES = [
  "Social",
  "Creative",
  "Competitive",
  "Casual",
  "Entertainment",
] as const;

export class ClubError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "ClubError";
    this.status = status;
  }
}

async function request<T>(
  path: string,
  init: { method?: string; body?: unknown; auth?: boolean } = {}
): Promise<T> {
  const base = getFluxRecApiBase();
  if (!base) throw new ClubError("The Flux Rec backend isn't configured yet.");
  const token = readStoredFluxToken();
  if (init.auth && !token) {
    throw new ClubError(
      "Sign in with your Flux Rec account first — clubs are your in-game clubs.",
      401
    );
  }
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      method: init.method ?? "GET",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.body !== undefined
          ? { "Content-Type": "application/json" }
          : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new ClubError(
      "Couldn't reach the Flux Rec backend. Check your connection and try again."
    );
  }
  const data = (await res.json().catch(() => null)) as
    | (T & { error?: string })
    | null;
  if (!res.ok) {
    throw new ClubError(
      data?.error ||
        (res.status === 404
          ? "That club could not be found."
          : "Something went wrong. Try again in a bit."),
      res.status
    );
  }
  return data as T;
}

export function hasClubSession(): boolean {
  return readStoredFluxToken() !== null;
}

/**
 * Notification-probe clubs left in the live game tables by backend test
 * runs (NotifRootClub…, NotifStillClub…, NotifProbeClub, NotifFix… — each
 * owned by a matching Notif… test account, empty description, default art).
 * There is no admin club-delete route (DELETE /fluxsocial/clubs/:id is
 * Creator-only), so until the backend deletes those rows this filter keeps
 * them out of every public list/search. It deliberately does NOT apply to
 * myClubs() or getClub(): the owning test account still sees its club and
 * can delete it from its club page. Remove this once the rows are gone.
 */
const PROBE_CLUB_NAME = /^Notif(?:RootClub|StillClub|ProbeClub|Fix)[0-9a-f]*$/i;

export function isProbeClub(
  club: Pick<GameClub, "Name" | "owner">
): boolean {
  if (!PROBE_CLUB_NAME.test(club.Name.trim())) return false;
  // Name pattern alone could one day be a real club; the probe rows are
  // also owned by Notif… test accounts. Owner is present on list payloads.
  return !club.owner || /^Notif/i.test(club.owner.username);
}

export async function listClubs(
  options: { query?: string; category?: string; count?: number } = {}
): Promise<{ clubs: GameClub[]; totalClubs: number; me: number | null }> {
  const params = new URLSearchParams();
  if (options.query) params.set("query", options.query);
  if (options.category) params.set("category", options.category);
  params.set("count", String(options.count ?? 60));
  const data = await request<{
    clubs: GameClub[];
    totalClubs: number;
    me: number | null;
  }>(`/fluxsocial/clubs?${params.toString()}`);
  const clubs = data.clubs.filter((club) => !isProbeClub(club));
  return {
    ...data,
    clubs,
    totalClubs: Math.max(clubs.length, data.totalClubs - (data.clubs.length - clubs.length)),
  };
}

export async function myClubs(): Promise<{ clubs: GameClub[]; me: number }> {
  return request("/fluxsocial/clubs/mine", { auth: true });
}

export interface ClubInput {
  name: string;
  description: string;
  category: string;
  visibility: "Public" | "Private";
  joinability: "Open" | "InviteOnly" | "AskToJoin";
  allowJuniors: boolean;
  mainImageName?: string;
  minLevel?: number;
  /** Edit-only on the backend (PATCH); applied after create by the caller. */
  customTags?: string[];
}

export async function createClub(input: ClubInput): Promise<GameClub> {
  assertContentAllowed(`${input.name} ${input.description}`, "group");
  const data = await request<{ club: GameClub }>("/fluxsocial/clubs", {
    method: "POST",
    body: input,
    auth: true,
  });
  return data.club;
}

export async function getClub(clubId: number): Promise<ClubDetail> {
  return request(`/fluxsocial/clubs/${clubId}`);
}

export async function updateClub(
  clubId: number,
  patch: Partial<ClubInput> & { customTags?: string[] }
): Promise<GameClub> {
  if (patch.name || patch.description) {
    assertContentAllowed(`${patch.name ?? ""} ${patch.description ?? ""}`, "group");
  }
  const data = await request<{ club: GameClub }>(`/fluxsocial/clubs/${clubId}`, {
    method: "PATCH",
    body: patch,
    auth: true,
  });
  return data.club;
}

export async function deleteClub(clubId: number): Promise<void> {
  await request(`/fluxsocial/clubs/${clubId}`, { method: "DELETE", auth: true });
}

export async function getClubMembers(
  clubId: number
): Promise<{ members: ClubMember[]; myMembershipType: number }> {
  return request(`/fluxsocial/clubs/${clubId}/members`);
}

/** Invite / approve / grant role / kick (0) / ban (-1). Server enforces tiers. */
export async function setClubMemberType(
  clubId: number,
  accountId: number,
  membershipType: number
): Promise<void> {
  await request(`/fluxsocial/clubs/${clubId}/members/${accountId}`, {
    method: "PUT",
    body: { membershipType },
    auth: true,
  });
}

export async function joinClub(
  clubId: number
): Promise<{ result: string; club: GameClub; myMembershipType: number }> {
  return request(`/fluxsocial/clubs/${clubId}/join`, {
    method: "POST",
    body: {},
    auth: true,
  });
}

export async function leaveClub(clubId: number): Promise<void> {
  await request(`/fluxsocial/clubs/${clubId}/leave`, {
    method: "POST",
    body: {},
    auth: true,
  });
}

export async function setHomeClub(clubId: number): Promise<void> {
  await request(`/fluxsocial/clubs/${clubId}/home`, {
    method: "POST",
    body: {},
    auth: true,
  });
}

export async function getClubAnnouncements(
  clubId: number
): Promise<ClubAnnouncement[]> {
  const data = await request<{ announcements: ClubAnnouncement[] }>(
    `/fluxsocial/clubs/${clubId}/announcements`
  );
  return data.announcements;
}

export async function postClubAnnouncement(
  clubId: number,
  input: { title: string; body: string; imageName?: string }
): Promise<void> {
  assertContentAllowed(`${input.title} ${input.body}`, "group");
  await request(`/fluxsocial/clubs/${clubId}/announcements`, {
    method: "POST",
    body: input,
    auth: true,
  });
}

export async function deleteClubAnnouncement(
  clubId: number,
  announcementId: number
): Promise<void> {
  await request(`/fluxsocial/clubs/${clubId}/announcements/${announcementId}`, {
    method: "DELETE",
    auth: true,
  });
}

export async function getClubEvents(clubId: number): Promise<ClubEvent[]> {
  const data = await request<{ events: ClubEvent[] }>(
    `/fluxsocial/clubs/${clubId}/events`
  );
  return data.events;
}

export async function setClubGalleryImage(
  clubId: number,
  index: number,
  imageName: string
): Promise<void> {
  await request(`/fluxsocial/clubs/${clubId}/gallery/${index}`, {
    method: "PUT",
    body: { imageName },
    auth: true,
  });
}

/**
 * Upload a club image from the device gallery. The nsfwjs gallery guard
 * runs on-device first (fail closed, same as post/profile uploads), then:
 *
 * 1. POST {accounts}/fluxsocial/clubs/image — stores bytes in the game's
 *    blob store + an `image` row owned by the caller, so the club routes
 *    accept the key and the game renders it. That route 503s until the
 *    FIRESTORE_SA_JSON secret is set on the accounts worker.
 * 2. On that 503 only, fall back to POST {api}/api/images/v4/uploadsaved —
 *    the api worker already has the blob-store secret, accepts the website
 *    session (fluxAccountId), and records the same owned `image` row.
 *    savedImageType 0 (None, not profile/sharecamera) + accessibility 0
 *    (private) so a club picture never overwrites the avatar and is not
 *    mirrored into the public photo feed; the img worker still serves it
 *    by key for the club page/game. The 503 happens before any store, so
 *    the fallback can never double-upload.
 */
const GAME_API_BASE = "https://api.ripo-ripoteam.workers.dev";
const IMG_BASE = "https://img.ripo-ripoteam.workers.dev";

export async function uploadClubImage(
  file: File
): Promise<{ imageName: string; imageUrl: string | null }> {
  const base = getFluxRecApiBase();
  const token = readStoredFluxToken();
  if (!base) throw new ClubError("The Flux Rec backend isn't configured yet.");
  if (!token) {
    throw new ClubError("Sign in with your Flux Rec account first.", 401);
  }
  if (!file.type.startsWith("image/")) {
    throw new ClubError("Choose an image file.");
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new ClubError("Club images must be under 8 MB.");
  }
  await assertGalleryImageAllowed(file, "club");

  const form = new FormData();
  form.append("file", file);
  let res: Response;
  try {
    res = await fetch(`${base}/fluxsocial/clubs/image`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
      signal: AbortSignal.timeout(60000),
    });
  } catch {
    throw new ClubError("Couldn't upload that image. Check your connection.");
  }
  const data = (await res.json().catch(() => null)) as {
    imageName?: string;
    imageUrl?: string | null;
    error?: string;
  } | null;
  if (res.ok && data?.imageName) {
    return { imageName: data.imageName, imageUrl: data.imageUrl ?? null };
  }
  if (res.status !== 503) {
    throw new ClubError(data?.error || "Image upload failed.", res.status);
  }

  const fallback = new FormData();
  fallback.append("file", file, file.name || "club.jpg");
  fallback.append(
    "imgMeta",
    JSON.stringify({ savedImageType: 0, accessibility: 0 })
  );
  let fallbackRes: Response;
  try {
    fallbackRes = await fetch(`${GAME_API_BASE}/api/images/v4/uploadsaved`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: fallback,
      signal: AbortSignal.timeout(60000),
    });
  } catch {
    throw new ClubError("Couldn't upload that image. Check your connection.");
  }
  const fallbackData = (await fallbackRes.json().catch(() => null)) as {
    ImageName?: string;
    imageName?: string;
    error?: string;
  } | null;
  const imageName = fallbackData?.ImageName ?? fallbackData?.imageName;
  if (!fallbackRes.ok || !imageName) {
    throw new ClubError(
      fallbackData?.error ||
        "Image upload isn't available right now — pick one of your in-game photos instead.",
      fallbackRes.status
    );
  }
  return {
    imageName,
    imageUrl: `${IMG_BASE}/${imageName.split("/").map(encodeURIComponent).join("/")}`,
  };
}

/** Invite a player by exact Flux Rec username (co-owner+, server-enforced). */
export async function inviteClubMemberByUsername(
  clubId: number,
  username: string,
  membershipType: number = ClubRole.Member
): Promise<void> {
  const clean = username.trim().replace(/^@/, "");
  if (!clean) throw new ClubError("Enter a Flux Rec username.");
  const profile = await request<{ account?: { accountId?: number } }>(
    `/fluxsocial/profile/public/by-username/${encodeURIComponent(clean)}`
  ).catch((e) => {
    if (e instanceof ClubError && e.status === 404) {
      throw new ClubError(`No Flux Rec player named @${clean}.`, 404);
    }
    throw e;
  });
  const accountId = profile.account?.accountId;
  if (!accountId) throw new ClubError(`No Flux Rec player named @${clean}.`, 404);
  await setClubMemberType(clubId, accountId, membershipType);
}

/** img-worker object key behind an in-game photo URL (its MainImageName). */
export function imageNameFromUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.endsWith("workers.dev")) return null;
    const key = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
    return key || null;
  } catch {
    return null;
  }
}
