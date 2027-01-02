/**
 * Photo cheers + comments — website reactions on in-game photos.
 *
 * Backend: accounts worker (rrflux `fix/photo-cheer-comments`):
 *   POST   {base}/fluxsocial/photo/:id/cheer          toggle my cheer
 *   GET    {base}/fluxsocial/photo/:id/social         cheers + mine + count
 *   GET    {base}/fluxsocial/photo/:id/comments       list + count
 *   POST   {base}/fluxsocial/photo/:id/comments       add { text }
 *   DELETE {base}/fluxsocial/photo/:id/comments/:cid  delete own comment
 * Auth is the Flux Social website session token (same one photos/rooms
 * use); reads of public photos work signed out. Counts are always the
 * server's real totals — nothing is estimated client-side beyond the
 * optimistic +/-1 while a toggle is in flight.
 */
import { assertContentAllowed } from "@/lib/automod";
import {
  getFluxRecApiBase,
  readStoredFluxToken,
} from "@/services/fluxrec-pairing";

export interface PhotoCheerResult {
  /** True when I now cheer this photo (after the toggle). */
  cheered: boolean;
  /** Real total cheers after the toggle. */
  cheers: number;
}

export interface PhotoSocialState {
  cheers: number;
  cheeredByMe: boolean;
  commentsCount: number;
}

export interface PhotoComment {
  id: number;
  accountId: number;
  username: string | null;
  displayName: string;
  profileImage: string | null;
  text: string;
  createdAt: string;
  mine: boolean;
  canDelete: boolean;
}

export const MAX_PHOTO_COMMENT_LENGTH = 500;

async function photoSocialFetch<T>(
  path: string,
  opts: { method?: string; body?: unknown; requireAuth?: boolean } = {}
): Promise<T> {
  const base = getFluxRecApiBase();
  if (!base) throw new Error("Flux Rec backend isn't configured.");
  const token = readStoredFluxToken();
  if (opts.requireAuth && !token) {
    throw new Error("Sign in with your Flux Rec account first.");
  }
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      method: opts.method ?? "GET",
      headers: {
        ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new Error("Couldn't reach Flux Rec — check your connection and try again.");
  }
  const data = (await res.json().catch(() => null)) as
    | (T & { error?: string })
    | null;
  if (!res.ok || !data) {
    if (res.status === 401) throw new Error("Sign in with your Flux Rec account first.");
    if (res.status === 404) throw new Error("This photo is private or no longer exists.");
    throw new Error(data?.error || "Something went wrong — try again in a bit.");
  }
  return data;
}

/**
 * Toggle my cheer on a photo. The contract other surfaces (feed card,
 * profile grid) call: resolves with the server's post-toggle state so
 * the UI can reconcile its optimistic count with the real total.
 */
export async function cheerPhoto(
  photoId: string | number
): Promise<PhotoCheerResult> {
  const data = await photoSocialFetch<{ cheered: boolean; cheers: number }>(
    `/fluxsocial/photo/${encodeURIComponent(String(photoId))}/cheer`,
    { method: "POST", requireAuth: true }
  );
  return { cheered: data.cheered === true, cheers: Math.max(0, data.cheers ?? 0) };
}

/** Real cheer total + whether I cheer it + live comment count. */
export async function fetchPhotoSocialState(
  photoId: string | number
): Promise<PhotoSocialState> {
  const data = await photoSocialFetch<PhotoSocialState>(
    `/fluxsocial/photo/${encodeURIComponent(String(photoId))}/social`
  );
  return {
    cheers: Math.max(0, data.cheers ?? 0),
    cheeredByMe: data.cheeredByMe === true,
    commentsCount: Math.max(0, data.commentsCount ?? 0),
  };
}

export async function fetchPhotoComments(
  photoId: string | number
): Promise<{ comments: PhotoComment[]; count: number }> {
  const data = await photoSocialFetch<{
    comments: PhotoComment[];
    count: number;
  }>(`/fluxsocial/photo/${encodeURIComponent(String(photoId))}/comments`);
  return {
    comments: Array.isArray(data.comments) ? data.comments : [],
    count: Math.max(0, data.count ?? 0),
  };
}

/**
 * Post a comment. Runs the same AutoMod preflight as post replies
 * before sending; the server re-checks and censors, so the returned
 * comment text is what actually stored.
 */
export async function postPhotoComment(
  photoId: string | number,
  text: string
): Promise<{ comment: PhotoComment; count: number }> {
  const clean = text.trim();
  if (!clean) throw new Error("Write a comment first.");
  if (clean.length > MAX_PHOTO_COMMENT_LENGTH) {
    throw new Error(`Comments are ${MAX_PHOTO_COMMENT_LENGTH} characters max.`);
  }
  assertContentAllowed(clean, "post");
  return photoSocialFetch<{ comment: PhotoComment; count: number }>(
    `/fluxsocial/photo/${encodeURIComponent(String(photoId))}/comments`,
    { method: "POST", body: { text: clean }, requireAuth: true }
  );
}

export async function deletePhotoComment(
  photoId: string | number,
  commentId: number
): Promise<{ count: number }> {
  return photoSocialFetch<{ count: number }>(
    `/fluxsocial/photo/${encodeURIComponent(String(photoId))}/comments/${commentId}`,
    { method: "DELETE", requireAuth: true }
  );
}
