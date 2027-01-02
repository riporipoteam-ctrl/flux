/**
 * @deprecated Communities became Clubs — the in-game clubs.
 *
 * This module used to be a separate Firestore "groups" system (the fake
 * community with its own members/ranks that never existed in Flux Rec).
 * It now delegates to services/game-clubs.ts so every remaining caller
 * (AskAI create, Explore search) creates/lists REAL in-game clubs.
 * Nothing here reads or writes the Firestore `groups` collection anymore;
 * old Firestore groups are not migrated or shown — they were never clubs.
 */

import type { Group } from "@/types";
import {
  createClub,
  getClub,
  listClubs,
  updateClub as updateGameClub,
  type GameClub,
} from "@/services/game-clubs";

function toGroup(club: GameClub): Group {
  return {
    id: String(club.ClubId),
    name: club.Name,
    slug: String(club.ClubId),
    description: club.Description,
    avatarUrl: club.imageUrl,
    bannerUrl: club.imageUrl,
    isPrivate: club.Visibility === 0,
    ownerId: String(club.CreatorAccountId),
    memberCount: club.MemberCount,
    decorationIds: [],
    createdAt: null,
    updatedAt: null,
  };
}

/** Create a real in-game club. Returns the club id as a string. */
export async function createGroup(input: {
  ownerId: string;
  name: string;
  description: string;
  isPrivate: boolean;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  rules?: string;
  extraRanks?: Array<{ name: string; color: string }>;
}): Promise<string> {
  // Game club names cap at 40 chars with basic punctuation; AskAI names can
  // be longer — trim to the game's rule instead of failing the create.
  const name = input.name.replace(/[^\p{Script=Latin}\p{Nd} .,'!?\-_&()#@:+]/gu, "").trim().slice(0, 40) || "Flux Club";
  const club = await createClub({
    name,
    description: input.description.slice(0, 512),
    category: "Social",
    visibility: input.isPrivate ? "Private" : "Public",
    joinability: "Open",
    allowJuniors: true,
  });
  return String(club.ClubId);
}

/** All public in-game clubs, most members first. */
export async function getGroups(max = 40): Promise<Group[]> {
  const { clubs } = await listClubs({ count: max });
  return clubs.map(toGroup);
}

export async function getGroup(id: string): Promise<Group | null> {
  const clubId = Number(id);
  if (!Number.isFinite(clubId) || clubId <= 0) return null;
  try {
    const detail = await getClub(clubId);
    return toGroup(detail.club);
  } catch {
    return null;
  }
}

/** Edit a club (co-owner+; server enforces). Banner/avatar URLs are not
 *  game image keys, so they are ignored rather than stored broken. */
export async function updateGroup(
  groupId: string,
  _ownerId: string,
  data: Partial<{
    name: string;
    description: string;
    isPrivate: boolean;
    avatarUrl: string | null;
    bannerUrl: string | null;
    rules: string;
    decorationIds: string[];
  }>
): Promise<void> {
  await updateGameClub(Number(groupId), {
    ...(data.name ? { name: data.name.slice(0, 40) } : {}),
    ...(data.description !== undefined
      ? { description: data.description.slice(0, 512) }
      : {}),
    ...(data.isPrivate !== undefined
      ? { visibility: data.isPrivate ? ("Private" as const) : ("Public" as const) }
      : {}),
  });
}
