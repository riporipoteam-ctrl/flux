/**
 * Game accounts sign in with a synthetic fluxrec-{id}@flux.sitey.my
 * address that is not a real mailbox. Never show it in the UI; real
 * account emails display as-is. Account data itself is untouched.
 */
export function isSyntheticEmail(email?: string | null): boolean {
  return /@flux\.sitey\.my$/i.test((email || "").trim());
}

export function visibleEmail(email?: string | null): string | null {
  if (!email || isSyntheticEmail(email)) return null;
  return email;
}
