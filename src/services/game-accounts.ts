/**
 * Game-account (Flux Rec) people search.
 *
 * The accounts worker exposes a public prefix search over game accounts:
 *   GET {accounts}/account/search?name=<prefix>
 * Case-insensitive "begins with" on username, alphabetical, capped at 20
 * (server/apps/accounts searchAccounts). There is NO substring/display-name
 * game search server-side, so partial matches only work as a username
 * prefix ("Ripo" finds Ripo6000; "6000" does not). Social (Firestore)
 * search still covers substring/display-name for profiles that exist there.
 *
 * Game-only accounts (never signed in to Flux social, so no Firestore
 * users doc) only exist here — without this call People search could
 * never surface them.
 */
import { fetchCmoRead } from "@/services/flux-fallback";
import { gameAvatarUrl, getFluxRecApiBase } from "@/services/fluxrec-pairing";

export interface GameAccount {
  accountId: number;
  username: string;
  displayName: string;
  profileImage?: string | null;
  bannerImage?: string | null;
  isJunior?: boolean;
  isDeveloper?: boolean;
  isModerator?: boolean;
  createdAt?: string | null;
}

export interface GameAccountSearchResult {
  accounts: GameAccount[];
  /** False when neither Cloudflare nor the CMO backup answered, so the UI
   * can say "couldn't reach" instead of a false "no matches". */
  reachable: boolean;
}

/** Username-prefix query, or "" when the text can never be a username
 * prefix (spaces/punctuation — display-name text stays social-only). */
export function normalizeGameSearchQuery(queryText: string): string {
  const clean = queryText.trim().replace(/^@+/, "").trim();
  if (!/^[A-Za-z0-9_]{2,20}$/.test(clean)) return "";
  return clean;
}

export function scoreGameAccount(queryText: string, account: GameAccount): number {
  const q = normalizeGameSearchQuery(queryText).toLowerCase();
  const username = String(account?.username || "").toLowerCase();
  if (!q || !username) return 0;
  if (username === q) return 1000;
  if (username.startsWith(q)) return 900 - Math.min(80, username.length - q.length);
  return 0;
}

/** Validate + dedupe + rank a raw /account/search payload. Pure: unit-tested. */
export function rankGameAccounts(queryText: string, raw: unknown): GameAccount[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const ranked: Array<{ account: GameAccount; score: number }> = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const username = typeof row.username === "string" ? row.username.trim() : "";
    const accountId = typeof row.accountId === "number" ? row.accountId : Number(row.accountId);
    if (!username || !Number.isFinite(accountId)) continue;
    const key = username.toLowerCase();
    if (seen.has(key)) continue;
    const account: GameAccount = {
      accountId,
      username,
      displayName:
        typeof row.displayName === "string" && row.displayName.trim()
          ? row.displayName
          : username,
      profileImage: typeof row.profileImage === "string" ? row.profileImage : null,
      bannerImage: typeof row.bannerImage === "string" ? row.bannerImage : null,
      isJunior: row.isJunior === true,
      isDeveloper: row.isDeveloper === true,
      isModerator: row.isModerator === true,
      createdAt: typeof row.createdAt === "string" ? row.createdAt : null,
    };
    const score = scoreGameAccount(queryText, account);
    if (score <= 0) continue;
    seen.add(key);
    ranked.push({ account, score });
  }
  return ranked
    .sort((a, b) => b.score - a.score || a.account.username.localeCompare(b.account.username))
    .map((entry) => entry.account);
}

export function gameAccountAvatarUrl(account: GameAccount): string | null {
  return gameAvatarUrl(account.profileImage);
}

function timeoutSignal(ms: number): AbortSignal | undefined {
  try {
    return typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
      ? AbortSignal.timeout(ms)
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Prefix-search game accounts. Cloudflare first (source of truth); on any
 * failure the CMO backup serves the same route (allowlisted read), so
 * People search keeps finding game accounts while Cloudflare is capped.
 */
export async function searchGameAccounts(
  queryText: string
): Promise<GameAccountSearchResult> {
  const prefix = normalizeGameSearchQuery(queryText);
  if (!prefix) return { accounts: [], reachable: true };
  const path = `/account/search?name=${encodeURIComponent(prefix)}`;
  const base = getFluxRecApiBase();
  if (base) {
    try {
      const res = await fetch(`${base}${path}`, { signal: timeoutSignal(10000) });
      if (res.ok) {
        return { accounts: rankGameAccounts(prefix, await res.json()), reachable: true };
      }
    } catch {
      /* fall through to the backup server */
    }
  }
  const cmo = await fetchCmoRead<unknown>(path, {
    validate: (data) => Array.isArray(data) && data.length > 0,
  }).catch(() => null);
  if (cmo !== null) return { accounts: rankGameAccounts(prefix, cmo), reachable: true };
  // CMO empty/gated and Cloudflare down are indistinguishable here; report
  // unreachable so the UI never claims "no matches" it cannot prove. A
  // nonsense query with Cloudflare up returns [] above with reachable true.
  return { accounts: [], reachable: false };
}

/** Exact game account by username (case-insensitive), or null. The exact
 * name as its own prefix sorts first server-side, so the 20-row cap
 * cannot hide it behind longer variants. */
export async function findGameAccountExact(
  username: string
): Promise<GameAccount | null> {
  const clean = username.trim().replace(/^@+/, "");
  if (!/^[A-Za-z0-9_]{2,20}$/.test(clean)) return null;
  const { accounts } = await searchGameAccounts(clean);
  return (
    accounts.find((account) => account.username.toLowerCase() === clean.toLowerCase()) ??
    null
  );
}

/** Public bio for a game account (GET /account/:id/bio), "" when unset/down. */
export async function fetchGameAccountBio(accountId: number): Promise<string> {
  const base = getFluxRecApiBase();
  if (!base || !Number.isFinite(accountId)) return "";
  try {
    const res = await fetch(`${base}/account/${accountId}/bio`, {
      signal: timeoutSignal(8000),
    });
    if (!res.ok) return "";
    const data = (await res.json()) as { bio?: unknown };
    return typeof data?.bio === "string" ? data.bio : "";
  } catch {
    return "";
  }
}
