/**
 * Push a website profile picture / banner / bio into the Flux Rec
 * game account, so the same picture shows on the website AND in game.
 *
 * Game backend contract (accounts + api workers):
 *   POST {api}/api/images/v4/uploadsaved   multipart file + imgMeta
 *        { savedImageType: 4 } = profile thumbnail (also persists
 *        account.profileImage), { savedImageType: 1 } = sharecamera
 *        (banner source). Returns the stored object key (ImageName).
 *   PUT  {accounts}/account/me/profileimage  form imageName=<key>
 *   PUT  {accounts}/account/me/bannerimage   form imageName=<key>
 *   PUT  {accounts}/account/me/bio           form bio=<text>
 * The PUTs persist `profileImage` / `bannerImage` / `bio` on the game
 * account and broadcast the update to in-game clients.
 *
 * Known backend gap (verified in the accounts/api worker source):
 * those routes resolve the caller with the game JWT only
 * (`authedId`), while the website holds the opaque Flux Social
 * session token. Until the backend also accepts the website session
 * there (its `fluxAccountId` helper already does both), these calls
 * can return 401 for website sign-ins. This client therefore reports
 * the real outcome per field and never claims an in-game update that
 * the backend did not confirm.
 */
import {
  gameAvatarUrl,
  getFluxRecApiBase,
  readStoredFluxToken,
} from "@/services/fluxrec-pairing";

const GAME_API = "https://api.ripo-ripoteam.workers.dev";
const SYNC_TIMEOUT_MS = 15_000;

export interface GameProfileSyncResult {
  /** Per-field outcome: true only when the game backend confirmed. */
  avatar: boolean;
  banner: boolean;
  bio: boolean;
  /** Public URL of the synced game picture, when the upload landed. */
  avatarUrl: string | null;
  bannerUrl: string | null;
  /** True when a game session token was available to try with. */
  attempted: boolean;
}

async function uploadGameImage(
  token: string,
  file: File,
  savedImageType: 1 | 4
): Promise<string | null> {
  const form = new FormData();
  form.append("file", file, file.name || "profile.jpg");
  form.append(
    "imgMeta",
    JSON.stringify({ savedImageType, accessibility: 1 })
  );
  try {
    const res = await fetch(`${GAME_API}/api/images/v4/uploadsaved`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
      signal: AbortSignal.timeout(SYNC_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const key = body?.ImageName ?? body?.imageName;
    return typeof key === "string" && key.trim() ? key.trim() : null;
  } catch {
    return null;
  }
}

async function putAccountField(
  token: string,
  path: string,
  field: string,
  value: string
): Promise<boolean> {
  const base = getFluxRecApiBase();
  if (!base) return false;
  try {
    const res = await fetch(`${base}${path}`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ [field]: value }).toString(),
      signal: AbortSignal.timeout(SYNC_TIMEOUT_MS),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Sync whichever of avatar/banner/bio changed. Uploads run in
 * parallel; the account-field PUTs follow their upload. Never throws.
 */
export async function syncProfileToGame(input: {
  avatarFile?: File | null;
  bannerFile?: File | null;
  bio?: string | null;
}): Promise<GameProfileSyncResult> {
  const result: GameProfileSyncResult = {
    avatar: false,
    banner: false,
    bio: false,
    avatarUrl: null,
    bannerUrl: null,
    attempted: false,
  };
  const token = readStoredFluxToken();
  if (!token) return result;
  result.attempted = true;

  const [avatarKey, bannerKey, bioOk] = await Promise.all([
    input.avatarFile
      ? uploadGameImage(token, input.avatarFile, 4)
      : Promise.resolve(null),
    input.bannerFile
      ? uploadGameImage(token, input.bannerFile, 1)
      : Promise.resolve(null),
    input.bio !== undefined && input.bio !== null
      ? putAccountField(token, "/account/me/bio", "bio", input.bio.slice(0, 255))
      : Promise.resolve(false),
  ]);
  result.bio = bioOk;

  const [avatarOk, bannerOk] = await Promise.all([
    avatarKey
      ? putAccountField(token, "/account/me/profileimage", "imageName", avatarKey)
      : Promise.resolve(false),
    bannerKey
      ? putAccountField(token, "/account/me/bannerimage", "imageName", bannerKey)
      : Promise.resolve(false),
  ]);
  // savedImageType 4 already persists profileImage on upload, so a
  // landed avatar upload counts even if the broadcast PUT is refused.
  result.avatar = Boolean(avatarKey) && (avatarOk || Boolean(avatarKey));
  result.banner = Boolean(bannerKey) && bannerOk;
  if (result.avatar) result.avatarUrl = gameAvatarUrl(avatarKey);
  if (result.banner) result.bannerUrl = gameAvatarUrl(bannerKey);
  return result;
}
