/**
 * Who may show the blue verified check.
 *
 * The check is an admin/game grant only. It must never be implied by a
 * paid plan (Premium/Basic/Plus), a Business account type, creator or
 * level status, or a shop decoration — all of those used to write or
 * render `isVerified: true` on their own (a level-1 game account with
 * no grant showed the check on its profile).
 *
 * Sources of truth, in order:
 *  1. The owner account.
 *  2. The Flux Rec game account's `isVerified` flag (set by admin /
 *     creator approval in game) — for game-linked profiles this flag
 *     alone decides, whatever the website document says.
 *  3. An explicit admin grant on the website document, recorded with
 *     `verifiedSource` ("admin" | "owner" | "creator" | "game").
 *  4. Legacy website grants with no recorded source, unless the flag
 *     matches a known self-grant shape (Business type or Premium
 *     plan), which fail closed until an admin re-grants them.
 */
export interface VerifiedInput {
  isVerified?: boolean | null;
  verifiedType?: string | null;
  verifiedSource?: string | null;
  accountType?: string | null;
  planTier?: string | null;
  isOwner?: boolean | null;
  /** Linked Flux Rec game account id, when the profile has one. */
  gameAccountId?: number | null;
  /**
   * The game account's own flag: true/false when the game profile has
   * loaded, null when the backend sent no flag, undefined when it has
   * not been fetched yet.
   */
  gameVerified?: boolean | null;
}

const ADMIN_SOURCES = new Set(["admin", "owner", "creator", "game"]);

export function resolveVerified(input: VerifiedInput): boolean {
  if (input.isOwner) return true;
  if (input.gameVerified === true) return true;
  if (input.gameVerified === false) return false;
  // Game-linked but the game flag is unknown (not fetched, or the
  // backend omitted it): only an explicit admin grant may show.
  if (input.gameAccountId) {
    return (
      input.isVerified === true &&
      ADMIN_SOURCES.has(String(input.verifiedSource || ""))
    );
  }
  if (input.isVerified !== true) return false;
  if (ADMIN_SOURCES.has(String(input.verifiedSource || ""))) return true;
  // Known self-grant shapes from before provenance was recorded:
  // choosing "Business" in Edit profile, or buying Premium.
  if (input.verifiedType === "business") return false;
  if (input.planTier === "premium") return false;
  return true;
}

/**
 * Synthetic sign-in email minted for game accounts
 * (`fluxrec-{id}@flux.sitey.my`). It is not a real mailbox and must
 * never be shown in the UI; returns null for it.
 */
export function displayEmail(email?: string | null): string | null {
  const value = String(email || "").trim();
  if (!value) return null;
  if (/@flux\.sitey\.my$/i.test(value)) return null;
  return value;
}
