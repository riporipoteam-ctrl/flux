/**
 * Flux Rec ↔ Flux Social pairing client.
 *
 * Talks to the accounts worker's Flux Social endpoints:
 *   POST {base}/fluxsocial/exchange { code }        → website session token
 *   GET  {base}/fluxsocial/me        (Bearer token) → linked account + privacy
 *   GET  {base}/fluxsocial/status    (Bearer token) → { linked, privacy }
 *   POST {base}/fluxsocial/unlink    (Bearer token) → revoke session
 *   GET  {base}/fluxsocial/privacy   (Bearer token) → visibility toggles
 *   POST {base}/fluxsocial/privacy   (Bearer token) → update visibility toggles
 *
 * The accounts worker base URL comes from NEXT_PUBLIC_FLUXREC_API.
 * The session token is kept in localStorage — it's an opaque, server-revocable
 * session (unlink kills it instantly), so no cookies/CSRF dance needed.
 */

import {
  clearFluxFallbackState,
  enqueueOutbox,
  fetchCmoReadResult,
  flushOutbox,
  getCmoApiBase,
  isBackendUnavailableStatus,
  markBackendDegraded,
  markBackendHealthy,
} from "@/services/flux-fallback";

export interface FluxSocialPrivacy {
  showProfile: boolean;
  showRooms: boolean;
  showPhotos: boolean;
  showInventions: boolean;
}

export interface FluxSetupFlags {
  credentials: boolean;
  birthday: boolean;
  avatar: boolean;
  orientationSeeded: boolean;
}

export interface FluxSocialLinkedAccount {
  accountId: number;
  username: string;
  displayName: string;
  profileImage?: string | null;
  isJunior?: boolean;
  setup?: FluxSetupFlags;
  isDeveloper?: boolean;
  isModerator?: boolean;
  privacy: FluxSocialPrivacy;
}

export interface FluxSocialExchangeResult {
  token: string;
  accountId: number;
  username: string;
  displayName: string;
  profileImage?: string | null;
  isJunior?: boolean;
  setup?: FluxSetupFlags;
  isDeveloper?: boolean;
  isModerator?: boolean;
  linkedAt: string;
}

/**
 * Website signup mints the actual Flux Rec game account (single auth
 * source): username + display name + email + password. NO birthday on
 * the website — birthday is asked in the game only. Same credentials
 * sign in to the game, where username/password are skipped; birthday +
 * avatar + Orientation setup remain there.
 */
export async function signUpFluxRecAccount(input: {
  username: string;
  displayName: string;
  email: string;
  password: string;
}): Promise<FluxSocialExchangeResult> {
  const base = requireBase();
  let res: Response;
  try {
    res = await fetch(`${base}/fluxsocial/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch {
    markBackendDegraded();
    throw new FluxPairingError("network", "Couldn't reach the Flux Rec backend. Check your connection and try again.");
  }
  const body = (await res.json().catch(() => null)) as
    | (FluxSocialExchangeResult & { success?: boolean; error?: string })
    | null;
  if (!res.ok || !body?.token) {
    if (isBackendUnavailableStatus(res.status)) markBackendDegraded();
    throw new FluxPairingError(
      res.status === 429 ? "throttled" : "server",
      body?.error || "Signup failed. Try again in a bit.",
      res.status
    );
  }
  seedFluxSession(body);
  return body;
}

/** Machine-readable pairing failure reason. */
export type FluxPairingErrorCode =
  | "not_configured" // NEXT_PUBLIC_FLUXREC_API missing
  | "bad_code" // 400 — unknown or malformed code
  | "expired_code" // 410 — code expired (single-use, 10 min TTL)
  | "throttled" // 429 — too many exchange attempts from this IP
  | "unauthorized" // 401 — session revoked/expired/invalid
  | "network" // fetch threw or backend unreachable
  | "server"; // other unexpected status

export class FluxPairingError extends Error {
  readonly code: FluxPairingErrorCode;
  readonly status: number | null;

  constructor(code: FluxPairingErrorCode, message: string, status: number | null = null) {
    super(message);
    this.name = "FluxPairingError";
    this.code = code;
    this.status = status;
  }
}

export const FLUX_TOKEN_STORAGE_KEY = "fluxrec.link.token";
/** Cached linked-account snapshot so a signed-in user paints Connected
 * instantly on load — no waiting on /me, no Connect flash. */
export const FLUX_ACCOUNT_STORAGE_KEY = "fluxrec.link.account";
/** Legacy key from the simulation era — stores the raw code, migrated away. */
const LEGACY_CODE_STORAGE_KEY = "fluxrec.linked";

/** Accounts worker base URL, e.g. https://accounts.fluxrec.net — no trailing slash. */
const DEFAULT_FLUXREC_API = "https://accounts.ripo-ripoteam.workers.dev";

export function getFluxRecApiBase(): string | null {
  const raw = process.env.NEXT_PUBLIC_FLUXREC_API?.trim();
  // The env var was never set in the Netlify/Pages builds, which silently
  // disabled pairing, the shop, photos and rooms on the live site. Default to
  // the production accounts worker so the integration works out of the box.
  return (raw || DEFAULT_FLUXREC_API).replace(/\/+$/, "");
}

function requireBase(): string {
  const base = getFluxRecApiBase();
  if (!base) {
    throw new FluxPairingError(
      "not_configured",
      "The Flux Rec backend isn't configured yet (NEXT_PUBLIC_FLUXREC_API). Linking ships with the backend update."
    );
  }
  return base;
}

function mapHttpError(
  status: number,
  context: "exchange" | "session" | "credentials"
): FluxPairingError {
  if (context === "credentials") {
    if (status === 401) {
      return new FluxPairingError(
        "unauthorized",
        "That username or password doesn't match a Flux Rec account.",
        status
      );
    }
    if (status === 429) {
      return new FluxPairingError(
        "throttled",
        "Too many attempts — wait a minute and try again.",
        status
      );
    }
  }
  if (context === "exchange") {
    if (status === 400) {
      return new FluxPairingError(
        "bad_code",
        "That code wasn't recognized. Check the 6-digit code in-game (Settings → Connect Flux account) and try again.",
        status
      );
    }
    if (status === 410) {
      return new FluxPairingError(
        "expired_code",
        "This code expired. Generate a fresh one in Flux Rec (Settings → Connect Flux account).",
        status
      );
    }
    if (status === 429) {
      return new FluxPairingError(
        "throttled",
        "Too many attempts — wait a minute and try again.",
        status
      );
    }
  }
  if (status === 401) {
    return new FluxPairingError(
      "unauthorized",
      "This Flux session is no longer valid. Link again with a fresh in-game code.",
      status
    );
  }
  return new FluxPairingError("server", "The Flux Rec backend returned an unexpected response. Try again in a bit.", status);
}

/** 8s fetch timeout so a hung Worker never leaves the UI "waiting". */
function timeoutSignal(): AbortSignal | undefined {
  try {
    return typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
      ? AbortSignal.timeout(20000)
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Seed token + account snapshot together. Sign-in/signup/link responses
 * already carry the full account — storing only the token left refresh
 * with nothing to paint when the first /me hit a transient error.
 */
function seedFluxSession(result: FluxSocialExchangeResult): void {
  if (!result?.token || !result?.accountId || !result?.username) return;
  storeFluxToken(result.token);
  storeFluxAccount({
    accountId: result.accountId,
    username: result.username,
    displayName: result.displayName || result.username,
    profileImage: result.profileImage ?? null,
    isJunior: result.isJunior === true,
    setup: result.setup,
    isDeveloper: result.isDeveloper === true,
    isModerator: result.isModerator === true,
    privacy: { showProfile: true, showRooms: true, showPhotos: true, showInventions: true },
  });
}

async function request<T>(
  path: string,
  opts: {
    method?: string;
    token?: string;
    body?: unknown;
    context: "exchange" | "session" | "credentials";
  }
): Promise<T> {
  const base = requireBase();
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      method: opts.method ?? "GET",
      headers: {
        ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: timeoutSignal(),
    });
  } catch {
    markBackendDegraded();
    throw new FluxPairingError(
      "network",
      "Couldn't reach the Flux Rec backend. Check your connection and try again."
    );
  }
  if (!res.ok) {
    if (isBackendUnavailableStatus(res.status)) markBackendDegraded();
    throw mapHttpError(res.status, opts.context);
  }
  markBackendHealthy();
  return (await res.json()) as T;
}

/**
 * Signed-in GET (me/status/privacy): CMO backup first with the same
 * website session token, Cloudflare second. A CMO success marks the
 * degraded flag source "cmo" (inside fetchCmoReadResult) and must not
 * clear it; a Cloudflare success clears it. 401 from both surfaces as
 * the usual unauthorized error from the Cloudflare attempt; a CMO 401
 * with Cloudflare healthy serves Cloudflare. Writes never use this —
 * exchange/link/unlink/privacy POST stay Cloudflare-only via request().
 */
async function requestRead<T>(
  path: string,
  token: string,
  validate: (data: T) => boolean
): Promise<T> {
  const cmo = await fetchCmoReadResult<T>(path, { token, validate });
  if (cmo.data !== null) return cmo.data;
  return request<T>(path, { token, context: "session" });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Exchange the 6-digit in-game pairing code for a website session token.
 * The code is single-use — it burns whether it succeeds or was expired.
 */
export async function exchangePairingCode(code: string): Promise<FluxSocialExchangeResult> {
  const clean = code.trim();
  if (!/^\d{6}$/.test(clean)) {
    throw new FluxPairingError(
      "bad_code",
      "Enter the 6-digit code shown in the game (Settings → Connect Flux account)."
    );
  }
  const result = await request<FluxSocialExchangeResult>("/fluxsocial/exchange", {
    method: "POST",
    body: { code: clean },
    context: "exchange",
  });
  seedFluxSession(result);
  return result;
}

/**
 * Link with the Flux Rec username + password — the same credentials used to
 * sign in to the game (and to Flux Social), so no pairing code is needed.
 * The password is verified server-side against the game account and never
 * stored. Returns the website session token, like the code exchange.
 */
export async function linkWithCredentials(
  username: string,
  password: string
): Promise<FluxSocialExchangeResult> {
  const result = await request<FluxSocialExchangeResult>("/fluxsocial/link-credentials", {
    method: "POST",
    body: { username: username.trim(), password },
    context: "credentials",
  });
  seedFluxSession(result);
  return result;
}

/**
 * Sign in to Flux Social with the Flux Rec game account itself — one account
 * everywhere, no separate Flux signup and no pairing code.
 *
 * The accounts worker verifies the game username + password
 * (link-credentials) and returns the website session token. The Firebase
 * session uses a deterministic email per game account and a password derived
 * from the game password, so only someone who knows the game password can
 * ever produce it. (Cloud Functions would mint custom tokens instead, but
 * the Firebase project has no billing, so functions cannot deploy.)
 */
export interface FluxRecSignInResult {
  sessionToken: string;
  account: {
    accountId: number;
    username: string;
    displayName: string;
    profileImage?: string | null;
    isJunior?: boolean;
    setup?: FluxSetupFlags;
  };
}

async function deriveFluxPassword(accountId: number, gamePassword: string): Promise<string> {
  const data = new TextEncoder().encode(`flux-signin-v1:${accountId}:${gamePassword}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export async function signInWithFluxRecAccount(
  username: string,
  password: string
): Promise<FluxRecSignInResult> {
  const linked = await linkWithCredentials(username, password);
  const email = `fluxrec-${linked.accountId}@flux.sitey.my`;
  const derived = await deriveFluxPassword(linked.accountId, password);

  const [{ getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword }, { app, db }] =
    await Promise.all([import("firebase/auth"), import("@/lib/firebase")]);
  const auth = getAuth(app);
  let uid: string;
  try {
    uid = (await signInWithEmailAndPassword(auth, email, derived)).user.uid;
  } catch (error) {
    const code = String((error as { code?: string })?.code || "");
    if (code !== "auth/user-not-found" && code !== "auth/invalid-credential") throw error;
    uid = (await createUserWithEmailAndPassword(auth, email, derived)).user.uid;
  }

  // Sync the Flux profile from the game account: same username, exactly the
  // in-game profile picture, onboarding already done in the game.
  try {
    const { doc, getDoc, setDoc } = await import("firebase/firestore");
    const avatarUrl = linked.profileImage ? gameAvatarUrl(linked.profileImage) : null;
    const userRef = doc(db, "users", uid);
    const existing = await getDoc(userRef);
    const data = existing.exists() ? existing.data() : {};
    const patch: Record<string, unknown> = {
      email,
      displayName: linked.displayName || linked.username,
      fluxRecAccountId: linked.accountId,
      onboardingComplete: true,
      isJunior: linked.isJunior === true,
      setupAvatarComplete: linked.setup?.avatar === true,
    };
    if (avatarUrl) patch.avatarUrl = avatarUrl;
    // Keep the game username's exact case ("Ripo6000", not "ripo6000"); the
    // reservation key stays lowercase for lookup.
    const gameUsername = linked.username;
    const usernameKey = gameUsername.toLowerCase();
    const currentUsername = typeof data.username === "string" ? data.username : "";
    if (
      /^[a-z0-9_]{3,}$/.test(usernameKey) &&
      (!currentUsername || currentUsername.toLowerCase() === usernameKey)
    ) {
      // The game account is the source of truth and the password just proved
      // ownership, so claim the handle even if an older site-only account
      // reserved it — otherwise the profile shows "@flux" with no username
      // and the public profile never resolves.
      patch.username = gameUsername;
    }
    // Profile patch FIRST: a denied reservation write must never block the
    // username landing on the profile (that left refresh showing "@flux").
    await setDoc(userRef, patch, { merge: true });
    if (patch.username) {
      try {
        await setDoc(doc(db, "usernames", usernameKey), { uid }, { merge: true });
      } catch { /* reservation is lookup sugar; profile already correct */ }
    }
  } catch {
    // Profile sync is best-effort; the session itself is what matters.
  }

  return {
    sessionToken: linked.token,
    account: {
      accountId: linked.accountId,
      username: linked.username,
      displayName: linked.displayName,
      profileImage: linked.profileImage ?? null,
      isJunior: linked.isJunior === true,
      setup: linked.setup,
    },
  };
}

/** Validate the stored session token — call on page load. */
export async function getFluxSocialMe(token: string): Promise<FluxSocialLinkedAccount> {
  return requestRead<FluxSocialLinkedAccount>(
    "/fluxsocial/me",
    token,
    (d) =>
      isRecord(d) &&
      typeof d.accountId === "number" &&
      typeof d.username === "string" &&
      d.username.length > 0
  );
}

const IMG_API = "https://img.ripo-ripoteam.workers.dev";

/**
 * Placeholder profile pictures the game stores before a player sets an
 * avatar/camera picture: every new account starts as
 * "DefaultProfileImage.jpg" (accounts-db defaultAccount), and the client
 * preset names ("recblue", …) resolve to the same 1x1 blank on the img
 * worker. They are NOT a picture — rendering them shows a white/blank
 * circle, which is exactly the "profile pictures don't show" bug in
 * admin. A real in-game picture is an object key the game uploaded:
 * "profile/<date>/<uuid>.jpg" (avatar render, ProfileThumbnail) or
 * "sharecamera/<date>/<uuid>.jpg" (camera picture).
 */
export function isDefaultGameProfileImage(
  profileImage?: string | null
): boolean {
  const value = profileImage?.trim().replace(/^\/+/, "") || "";
  if (!value) return true;
  if (/^defaultprofileimage\.(jpe?g|png)$/i.test(value)) return true;
  if (/^rec[a-z]+$/i.test(value)) return true;
  // Already-expanded placeholder URL (synced to a Flux profile earlier).
  return /\/defaultprofileimage\.(jpe?g|png)(\?|#|$)/i.test(value);
}

/** Encode an img-worker object key segment by segment (slashes stay). */
function encodeImageKey(key: string): string {
  return key
    .replace(/^\/+/, "")
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

/**
 * Full URL for a game profile image value (object key or already a URL),
 * exactly the picture the game shows. Null for the placeholder values
 * above so callers render their initials/portrait fallback instead of a
 * blank 1x1.
 */
export function gameAvatarUrl(profileImage?: string | null): string | null {
  const value = profileImage?.trim();
  if (!value || isDefaultGameProfileImage(value)) return null;
  return /^https?:\/\//i.test(value)
    ? value
    : `${IMG_API}/${encodeImageKey(value)}`;
}

/**
 * Backup URL for a game image when the Cloudflare img worker is capped /
 * unreachable: the CMO server's /img/<key> route. Accepts an object key
 * or a full img-worker URL (detail/spectate photo URLs). Null when the
 * value is a placeholder or not a game image at all.
 */
export function gameImageFallbackUrl(
  image?: string | null
): string | null {
  const value = image?.trim();
  if (!value || isDefaultGameProfileImage(value)) return null;
  let key = value;
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      if (!url.hostname.endsWith("workers.dev")) return null;
      key = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
    } catch {
      return null;
    }
  }
  if (!key || isDefaultGameProfileImage(key)) return null;
  return `${getCmoApiBase()}/img/${encodeImageKey(key)}`;
}

/**
 * Make the Flux profile picture exactly the in-game one. The game is the
 * source of truth: whenever the linked account's profile image differs from
 * the Flux avatar, overwrite it. Best-effort — never blocks linking.
 */
export async function syncGameAvatarToProfile(
  uid: string,
  profileImage?: string | null,
  currentAvatarUrl?: string | null
): Promise<boolean> {
  const url = gameAvatarUrl(profileImage);
  if (!uid || !url || url === currentAvatarUrl) return false;
  try {
    const { updateUserProfile } = await import("@/services/users");
    await updateUserProfile(uid, { avatarUrl: url });
    return true;
  } catch {
    return false;
  }
}

/** Lightweight link status (accepts either game JWT or website token). */
export async function getFluxSocialStatus(token: string): Promise<{ linked: boolean; privacy: FluxSocialPrivacy }> {
  return requestRead("/fluxsocial/status", token, (d) =>
    isRecord(d) && typeof d.linked === "boolean"
  );
}

/** Revoke the website session — instant, idempotent. */
export async function unlinkFluxSocial(token: string): Promise<void> {
  await request<{ success: boolean }>("/fluxsocial/unlink", {
    method: "POST",
    token,
    context: "session",
  });
}

export async function getFluxSocialPrivacy(token: string): Promise<FluxSocialPrivacy> {
  return requestRead<FluxSocialPrivacy>(
    "/fluxsocial/privacy",
    token,
    (d) =>
      isRecord(d) &&
      ["showProfile", "showRooms", "showPhotos", "showInventions"].some(
        (k) => typeof d[k] === "boolean"
      )
  );
}

export async function updateFluxSocialPrivacy(
  token: string,
  patch: Partial<FluxSocialPrivacy>
): Promise<FluxSocialPrivacy> {
  try {
    return await request<FluxSocialPrivacy>("/fluxsocial/privacy", {
      method: "POST",
      token,
      body: patch,
      context: "session",
    });
  } catch (error) {
    const status = error instanceof FluxPairingError ? error.status : null;
    const unavailable =
      (error instanceof FluxPairingError && error.code === "network") ||
      (status !== null && isBackendUnavailableStatus(status));
    if (!unavailable) throw error;
    // Idempotent toggle write: queue for replay to Cloudflare (source of
    // truth) and reflect the chosen state locally. The degraded banner
    // tells the user it will sync; /me corrects it if replay is rejected.
    const current: FluxSocialPrivacy = readStoredFluxAccount()?.privacy ?? {
      showProfile: true, showRooms: true, showPhotos: true, showInventions: true,
    };
    const merged = { ...current, ...patch };
    enqueueOutbox({ key: "privacy", method: "POST", path: "/fluxsocial/privacy", body: merged });
    const account = readStoredFluxAccount();
    if (account) storeFluxAccount({ ...account, privacy: merged });
    return merged;
  }
}

/** Replay queued idempotent writes to Cloudflare with the current token. */
export async function flushFluxOutbox(): Promise<void> {
  const token = readStoredFluxToken();
  const base = getFluxRecApiBase();
  if (!token || !base) return;
  await flushOutbox(async (entry) => {
    const res = await fetch(`${base}${entry.path}`, {
      method: entry.method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(entry.body),
      signal: timeoutSignal(),
    });
    return res.status;
  });
}

// ---- localStorage helpers ----------------------------------------------------

function storageAvailable(): boolean {
  try {
    return typeof window !== "undefined" && !!window.localStorage;
  } catch {
    return false;
  }
}

export function readStoredFluxToken(): string | null {
  if (!storageAvailable()) return null;
  try {
    // Clean up the simulation-era key on the way through.
    const legacy = window.localStorage.getItem(LEGACY_CODE_STORAGE_KEY);
    if (legacy) window.localStorage.removeItem(LEGACY_CODE_STORAGE_KEY);
    return window.localStorage.getItem(FLUX_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function storeFluxToken(token: string): void {
  if (!storageAvailable()) return;
  try {
    window.localStorage.setItem(FLUX_TOKEN_STORAGE_KEY, token);
    window.localStorage.removeItem(LEGACY_CODE_STORAGE_KEY);
  } catch {
    /* storage unavailable */
  }
}

export function clearStoredFluxToken(): void {
  if (!storageAvailable()) return;
  try {
    window.localStorage.removeItem(FLUX_TOKEN_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_CODE_STORAGE_KEY);
  } catch {
    /* storage unavailable */
  }
}

export function readStoredFluxAccount(): FluxSocialLinkedAccount | null {
  if (!storageAvailable()) return null;
  try {
    const parsed = JSON.parse(
      window.localStorage.getItem(FLUX_ACCOUNT_STORAGE_KEY) || "null"
    ) as FluxSocialLinkedAccount | null;
    return parsed?.accountId && parsed?.username ? parsed : null;
  } catch {
    return null;
  }
}

export function storeFluxAccount(account: FluxSocialLinkedAccount): void {
  if (!storageAvailable()) return;
  try {
    window.localStorage.setItem(FLUX_ACCOUNT_STORAGE_KEY, JSON.stringify(account));
  } catch { /* storage unavailable */ }
}

export function clearStoredFluxAccount(): void {
  if (!storageAvailable()) return;
  try { window.localStorage.removeItem(FLUX_ACCOUNT_STORAGE_KEY); } catch { /* ignore */ }
  // Cached game data + queued writes belong to the signed-out account.
  clearFluxFallbackState();
}

/**
 * PERMANENT CONNECTION. A signed-in Flux user is connected to Flux Rec —
 * no Connect button, no pairing code, no waiting. Call on sign-in and on
 * page load: a stored session is validated (and only a real 401 clears
 * it — a transient network/quota error must NEVER disconnect anyone);
 * a missing/dead session is silently re-issued by the backend from the
 * Firebase sign-in itself. Returns the connected account, or null only
 * when nobody is signed in / the sign-in cannot prove a game account.
 */
let ensureInflight: Promise<FluxSocialLinkedAccount | null> | null = null;
/* Short-lived success cache: auth listener + refreshFluxLink + the
   /flux-rec page used to each burn their own /me on every refresh.
   Same token within 60s = same answer, no extra Workers requests. */
let ensureCache: { token: string; account: FluxSocialLinkedAccount; at: number } | null = null;
export function ensureFluxConnection(): Promise<FluxSocialLinkedAccount | null> {
  if (ensureInflight) return ensureInflight;
  ensureInflight = (async () => {
    const stored = readStoredFluxToken();
    if (stored && ensureCache?.token === stored && Date.now() - ensureCache.at < 60_000) {
      return ensureCache.account;
    }
    if (stored) {
      try {
        const me = await getFluxSocialMe(stored);
        storeFluxAccount(me);
        void flushFluxOutbox(); // backend answered: replay any queued writes
        ensureCache = { token: stored, account: me, at: Date.now() };
        return me;
      } catch (error) {
        const status = error instanceof FluxPairingError ? error.status : null;
        if (status !== 401) return readStoredFluxAccount(); // transient: stay connected
        ensureCache = null;
        clearStoredFluxToken();
      }
    }
    try {
      const [{ getAuth }, { app }] = await Promise.all([
        import("firebase/auth"),
        import("@/lib/firebase"),
      ]);
      const user = getAuth(app).currentUser;
      if (!user || user.isAnonymous) return readStoredFluxAccount();
      const idToken = await user.getIdToken();
      const base = requireBase();
      const res = await fetch(`${base}/fluxsocial/session-from-signin`, {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` },
        signal: timeoutSignal(),
      });
      if (!res.ok) return readStoredFluxAccount();
      const body = (await res.json()) as FluxSocialExchangeResult;
      if (!body?.token) return readStoredFluxAccount();
      storeFluxToken(body.token);
      const me = await getFluxSocialMe(body.token).catch(() => null);
      const account: FluxSocialLinkedAccount = me ?? {
        accountId: body.accountId,
        username: body.username,
        displayName: body.displayName,
        profileImage: body.profileImage ?? null,
        isJunior: body.isJunior === true,
        setup: body.setup,
        privacy: { showProfile: true, showRooms: true, showPhotos: true, showInventions: true },
      };
      storeFluxAccount(account);
      ensureCache = { token: body.token, account, at: Date.now() };
      return account;
    } catch {
      return readStoredFluxAccount();
    }
  })().finally(() => { ensureInflight = null; });
  return ensureInflight;
}

export type TokenPackId = "tokens1000" | "tokens5000" | "tokens15000";

export const TOKEN_PACKS: Array<{ id: TokenPackId; tokens: number; coins: number }> = [
  { id: "tokens1000", tokens: 1000, coins: 200 },
  { id: "tokens5000", tokens: 5000, coins: 800 },
  { id: "tokens15000", tokens: 15000, coins: 2000 },
];

export interface TokenPackPurchase {
  tokens: number;
  coins: number;
  packId: TokenPackId;
}

/**
 * Buy a token pack with Flux Coins. The accounts worker verifies the
 * Firebase ID token, debits the coins in Firestore (with the caller's own
 * token, so rules see the owner), and credits the game balance live.
 * (No Cloud Function: the Firebase project has no billing.)
 */
export async function buyTokenPack(packId: TokenPackId): Promise<TokenPackPurchase> {
  const [{ getAuth }, { app }] = await Promise.all([
    import("firebase/auth"),
    import("@/lib/firebase"),
  ]);
  const user = getAuth(app).currentUser;
  if (!user) throw new Error("Sign in first.");
  const idToken = await user.getIdToken();

  const base = getFluxRecApiBase();
  if (!base) throw new Error("not_configured");
  const res = await fetch(`${base}/fluxsocial/shop/buy-token-pack`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${idToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ packId }),
  });
  const body = (await res.json().catch(() => null)) as
    | { tokens: number; coins: number; packId: TokenPackId }
    | { error?: string }
    | null;
  if (!res.ok || !body || !("tokens" in body)) {
    throw new Error(
      body && "error" in body && body.error ? body.error : `purchase failed: ${res.status}`
    );
  }
  return { tokens: body.tokens, coins: body.coins, packId: body.packId };
}
