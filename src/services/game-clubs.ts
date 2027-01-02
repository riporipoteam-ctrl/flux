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

export async function listClubs(
  options: { query?: string; category?: string; count?: number } = {}
): Promise<{ clubs: GameClub[]; totalClubs: number; me: number | null }> {
  const params = new URLSearchParams();
  if (options.query) params.set("query", options.query);
  if (options.category) params.set("category", options.category);
  params.set("count", String(options.count ?? 60));
  return request(`/fluxsocial/clubs?${params.toString()}`);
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
 * Upload a club image from the device gallery. The backend stores it in the
 * game's image store and returns the key the game renders.
 *
 * TODO(lane N moderation): when the shared image-moderation guard lands,
 * call it here (pre-upload, on the File) and server-side in
 * POST /fluxsocial/clubs/image before putBlob. Until then the upload is
 * size/type-checked only — do not claim it is moderated.
 */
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
  if (!res.ok || !data?.imageName) {
    throw new ClubError(data?.error || "Image upload failed.", res.status);
  }
  return { imageName: data.imageName, imageUrl: data.imageUrl ?? null };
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
