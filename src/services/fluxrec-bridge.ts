import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
} from "firebase/auth";
import { doc, getDoc, serverTimestamp, updateDoc } from "firebase/firestore";
import { auth, db, isFirebaseConfigured } from "@/lib/firebase";
import { claimUsername, ensureUserDocument, isUsernameAvailable } from "@/services/users";
import { createPost } from "@/services/posts";
import {
  getPlayerPhotos,
  getStoredSession,
  reportActivity,
  setPhotoVisibility,
  type FluxRecSession,
  type GamePhoto,
} from "@/services/fluxrec-account";

function authCode(e: unknown): string {
  return String((e as { code?: string })?.code || (e instanceof Error ? e.message : e) || "");
}

/** Pick the game username as the Flux handle, adding a numeric suffix only when it is taken. */
async function pickHandle(base: string): Promise<string> {
  let clean = base.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20);
  if (clean.length < 3) clean = (clean + "flux").slice(0, 20);
  if (await isUsernameAvailable(clean).catch(() => false)) return clean;
  for (let i = 2; i < 200; i++) {
    const suffix = String(i);
    const candidate = clean.slice(0, 20 - suffix.length) + suffix;
    if (await isUsernameAvailable(candidate).catch(() => false)) return candidate;
  }
  return clean.slice(0, 14) + String(Date.now()).slice(-6);
}

/** Save the game link on the Flux user doc. */
export async function linkGameAccountToUser(uid: string, session: FluxRecSession): Promise<void> {
  await updateDoc(doc(db, "users", uid), {
    gameAccountId: session.account.accountId,
    gameUsername: session.account.username,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Sign into Firebase with the deterministic credential from a game session.
 * Creates the Firebase user + Flux profile (handle = game username) the first time.
 */
export async function signInFirebaseWithGameSession(session: FluxRecSession): Promise<void> {
  if (!isFirebaseConfigured) throw new Error("Firebase authentication is not configured yet.");
  const { email, password } = session.firebase;
  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    await linkGameAccountToUser(cred.user.uid, session).catch(() => undefined);
    return;
  } catch (e) {
    const code = authCode(e);
    if (!code.includes("user-not-found") && !code.includes("invalid-credential")) throw e;
  }
  let cred;
  try {
    cred = await createUserWithEmailAndPassword(auth, email, password);
  } catch (e) {
    if (authCode(e).includes("email-already-in-use")) throw new Error("Couldn't sign in to Flux with this game account. Try again in a moment.");
    throw e;
  }
  const displayName = session.account.displayName || session.account.username;
  await updateProfile(cred.user, { displayName, photoURL: session.account.profileImage || undefined }).catch(() => undefined);
  await ensureUserDocument(cred.user.uid, email, displayName, session.account.profileImage);
  const handle = await pickHandle(session.account.username);
  await claimUsername(cred.user.uid, handle);
  await updateDoc(doc(db, "users", cred.user.uid), {
    displayName,
    onboardingComplete: true,
    onboardingRequired: false,
    gameAccountId: session.account.accountId,
    gameUsername: session.account.username,
    updatedAt: serverTimestamp(),
  });
}

/** Turn a private game photo into a Flux post, make it public and report it. */
export async function shareGamePhoto(uid: string, photo: GamePhoto, text: string): Promise<string> {
  const postId = await createPost({
    authorId: uid,
    text: text.trim() || gamePhotoCaption(photo),
    extraMedia: [{ type: "image", url: photo.url }],
    postId: `gamephoto_${photo.id}`,
    skipActivity: true,
  });
  await setPhotoVisibility(photo.id, "public").catch(() => undefined);
  reportActivity("game_photo_shared", postId);
  return postId;
}

export function gamePhotoCaption(photo: GamePhoto): string {
  return `Taken in ${photo.roomName || "a room"} on Flux Rec`;
}

let syncing = false;
/** Create Flux posts for the owner's public game photos that were not posted yet (doc id gamephoto_<photoId>). */
export async function syncPublicGamePhotos(uid: string): Promise<number> {
  const session = getStoredSession();
  if (!session || syncing) return 0;
  syncing = true;
  let created = 0;
  try {
    const photos = await getPlayerPhotos(session.account.accountId, 100);
    for (const p of photos.filter((x) => x.visibility === "public").slice(0, 30)) {
      const id = `gamephoto_${p.id}`;
      const exists = await getDoc(doc(db, "posts", id)).then((s) => s.exists()).catch(() => true);
      if (exists) continue;
      await createPost({ authorId: uid, text: gamePhotoCaption(p), extraMedia: [{ type: "image", url: p.url }], postId: id, skipActivity: true });
      created++;
    }
  } catch {
    /* API offline: try again next session load */
  } finally {
    syncing = false;
  }
  return created;
}
