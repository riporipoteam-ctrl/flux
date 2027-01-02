import { FirebaseError } from "firebase/app";
import { getDownloadURL, ref, uploadBytesResumable } from "firebase/storage";
import { auth, storage } from "@/lib/firebase";
import { processProfileAvatar, processProfileBanner, processStoryImage } from "@/lib/media-processing";
import { assertGalleryImageAllowed } from "@/lib/image-guard";

export type UploadProgress = (percent: number) => void;

function storageMessage(error: unknown): string {
  if (!(error instanceof FirebaseError)) return error instanceof Error ? error.message : "The upload failed for an unknown reason.";
  if (error.code === "storage/unauthorized") return "This upload was not accepted. Sign in again and try once more.";
  if (error.code === "storage/canceled") return "The upload was cancelled.";
  if (error.code === "storage/retry-limit-exceeded") return "The upload timed out. Check your connection and try again.";
  if (error.code === "storage/quota-exceeded") return "Uploads are full right now. Try again later.";
  if (error.code === "storage/object-not-found") return "The upload did not finish. Try again.";
  if (error.code === "storage/unknown") {
    const response = typeof error.customData?.serverResponse === "string" ? error.customData.serverResponse : "";
    return "The upload hit a server error. Check your connection and try again.";
  }
  return "The upload failed. Check your connection and try again.";
}

function safeStoragePath(path: string): string {
  return path.split("/").filter(Boolean).map((part) => part.replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 120) || "file").join("/");
}

function retryable(error: unknown): boolean {
  if (error instanceof FirebaseError) return ["storage/unknown", "storage/retry-limit-exceeded", "storage/server-file-wrong-size"].includes(error.code);
  return error instanceof Error && /network|timeout|offline|fetch/i.test(error.message);
}

async function uploadAttempt(path: string, file: File, onProgress?: UploadProgress): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) throw new Error("Sign in again before uploading media.");
  if (!file.size) throw new Error("The selected file is empty.");
  await currentUser.getIdToken();

  const storageRef = ref(storage, safeStoragePath(path));
  const task = uploadBytesResumable(storageRef, file, {
    contentType: file.type || "application/octet-stream",
    cacheControl: "public,max-age=31536000,immutable",
    customMetadata: { originalName: file.name.slice(0, 180), uploadedBy: currentUser.uid },
  });

  await new Promise<void>((resolve, reject) => {
    const timeout = globalThis.setTimeout(() => {
      task.cancel();
      reject(new Error("The upload took longer than 60 seconds and was stopped."));
    }, 60_000);
    task.on("state_changed", (snapshot) => {
      onProgress?.(Math.round((snapshot.bytesTransferred / Math.max(1, snapshot.totalBytes)) * 100));
    }, (error) => {
      globalThis.clearTimeout(timeout);
      reject(error);
    }, () => {
      globalThis.clearTimeout(timeout);
      resolve();
    });
  });
  onProgress?.(100);
  return getDownloadURL(task.snapshot.ref);
}

export async function uploadImage(path: string, file: File, onProgress?: UploadProgress): Promise<string> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await uploadAttempt(path, file, onProgress);
    } catch (error) {
      lastError = error;
      if (error instanceof FirebaseError && error.code === "storage/unauthorized" && auth.currentUser) await auth.currentUser.getIdToken(true).catch(() => undefined);
      if (!retryable(error) || attempt === 2) break;
      onProgress?.(0);
      await new Promise((resolve) => globalThis.setTimeout(resolve, 650 * (attempt + 1)));
    }
  }
  throw new Error(storageMessage(lastError));
}

export async function uploadAvatar(uid: string, file: File, onProgress?: UploadProgress): Promise<string> {
  await assertGalleryImageAllowed(file, "profile");
  const processed = await processProfileAvatar(file);
  return uploadImage(`avatars/${uid}/${Date.now()}-${crypto.randomUUID()}.webp`, processed.file, onProgress);
}

export async function uploadBanner(uid: string, file: File, onProgress?: UploadProgress): Promise<string> {
  await assertGalleryImageAllowed(file, "profile");
  const processed = await processProfileBanner(file);
  return uploadImage(`banners/${uid}/${Date.now()}-${crypto.randomUUID()}.webp`, processed.file, onProgress);
}

export async function uploadPostMedia(uid: string, postId: string, original: File, index: number, onProgress?: UploadProgress): Promise<string> {
  if (original.type.startsWith("video/")) {
    if (original.size > 100 * 1024 * 1024) throw new Error("Post videos must be under 100 MB.");
    const ext = original.name.split(".").pop()?.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8) || "mp4";
    return uploadImage(`posts/${uid}/${postId}/${index}-${Date.now()}.${ext}`, original, onProgress);
  }

  if (original.type === "image/gif") {
    if (original.size > 18 * 1024 * 1024) throw new Error("GIFs must be under 18 MB.");
    await assertGalleryImageAllowed(original, "post");
    return uploadImage(`posts/${uid}/${postId}/${index}-${Date.now()}.gif`, original, onProgress);
  }

  if (!original.type.startsWith("image/")) throw new Error("Choose an image or video file.");
  if (original.size > 35 * 1024 * 1024) throw new Error("Images must be under 35 MB before processing.");
  await assertGalleryImageAllowed(original, "post");
  const processed = await processStoryImage(original, { maxDimension: 1600, quality: 0.82 });
  return uploadImage(`posts/${uid}/${postId}/${index}-${Date.now()}.webp`, processed.file, onProgress);
}

export async function uploadChatMedia(uid: string, conversationId: string, file: File): Promise<string> {
  if (file.size > 50 * 1024 * 1024) throw new Error("Chat files must be under 50 MB");
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-100) || "file";
  return uploadImage(`chats/${conversationId}/${uid}/${Date.now()}-${safeName}`, file);
}

export function fileToMediaType(file: File): "image" | "video" | "gif" {
  if (file.type === "image/gif") return "gif";
  if (file.type.startsWith("video/")) return "video";
  return "image";
}

/** Club (group) photo/banner: gallery surface, guard-checked before upload. */
export async function uploadClubImage(path: string, file: File, onProgress?: UploadProgress): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  await assertGalleryImageAllowed(file, "club");
  return uploadImage(path, file, onProgress);
}
