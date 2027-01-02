import {
  collection,
  getCountFromServer,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  increment,
  writeBatch,
  limit,
  query,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getUser } from "./users";
import type { UserProfile } from "@/types";
import { createNotification } from "./notifications";

export async function isFollowing(
  followerId: string,
  followingId: string
): Promise<boolean> {
  const snap = await getDoc(
    doc(db, "users", followerId, "following", followingId)
  );
  return snap.exists();
}

export async function followUser(
  followerId: string,
  followingId: string
): Promise<void> {
  if (followerId === followingId) return;

  const already = await isFollowing(followerId, followingId);
  if (already) return;

  const batch = writeBatch(db);
  const followingRef = doc(db, "users", followerId, "following", followingId);
  const followerRef = doc(db, "users", followingId, "followers", followerId);
  const followerUser = doc(db, "users", followerId);
  const followingUser = doc(db, "users", followingId);

  batch.set(followingRef, {
    uid: followingId,
    createdAt: serverTimestamp(),
  });
  batch.set(followerRef, {
    uid: followerId,
    createdAt: serverTimestamp(),
  });

  batch.update(followerUser, { followingCount: increment(1) });
  batch.update(followingUser, { followersCount: increment(1) });

  await batch.commit();

  void (async () => {
    try {
      const { bumpChallengeProgress } = await import("./shop");
      await bumpChallengeProgress(followerId, "follow");
    } catch { /* optional */ }
    await createNotification({
      userId: followingId,
      actorId: followerId,
      type: "follow",
      message: "started following you",
    }).catch(() => undefined);
  })();
}

export async function unfollowUser(
  followerId: string,
  followingId: string
): Promise<void> {
  const already = await isFollowing(followerId, followingId);
  if (!already) return;

  const batch = writeBatch(db);
  batch.delete(doc(db, "users", followerId, "following", followingId));
  batch.delete(doc(db, "users", followingId, "followers", followerId));

  const followerUser = doc(db, "users", followerId);
  const followingUser = doc(db, "users", followingId);
  batch.update(followerUser, { followingCount: increment(-1) });
  batch.update(followingUser, { followersCount: increment(-1) });

  await batch.commit();
}

export async function getFollowingIds(uid: string): Promise<string[]> {
  const snap = await getDocs(
    query(collection(db, "users", uid, "following"), limit(500))
  );
  return snap.docs.map((d) => d.id);
}

export async function getFollowers(
  uid: string,
  max = 50
): Promise<UserProfile[]> {
  const snap = await getDocs(
    query(collection(db, "users", uid, "followers"), limit(max))
  );
  const users = await Promise.all(snap.docs.map((d) => getUser(d.id)));
  return users.filter(Boolean) as UserProfile[];
}

export async function getFollowing(
  uid: string,
  max = 50
): Promise<UserProfile[]> {
  const snap = await getDocs(
    query(collection(db, "users", uid, "following"), limit(max))
  );
  const users = await Promise.all(snap.docs.map((d) => getUser(d.id)));
  return users.filter(Boolean) as UserProfile[];
}

/**
 * Exact subscriber counts from the followers/following subcollections.
 * The denormalized followersCount/followingCount on the user doc drift
 * (increment batches from older clients, manual edits, partial writes),
 * which is why profile pages showed wrong subscriber numbers while the
 * clickable list showed the real people. The subcollections are the
 * source of truth; null means the count read failed and the caller
 * should keep the stored number.
 */
export async function getFollowCounts(
  uid: string
): Promise<{ followers: number; following: number } | null> {
  try {
    const [followers, following] = await Promise.all([
      getCountFromServer(collection(db, "users", uid, "followers")),
      getCountFromServer(collection(db, "users", uid, "following")),
    ]);
    return {
      followers: followers.data().count,
      following: following.data().count,
    };
  } catch {
    return null;
  }
}
