"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  getAdditionalUserInfo,
  GoogleAuthProvider,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from "firebase/auth";
import { auth, isFirebaseConfigured } from "@/lib/firebase";
import {
  clearOnboardingPending,
  markOnboardingPending,
  markStickyOnboardingComplete,
} from "@/lib/onboarding-state";
import { ensureUserDocument, getUserByUsername, healGameIdentity, touchUserPresence } from "@/services/users";
import type { UserProfile } from "@/types";

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  refreshProfile: () => Promise<void>;
  updateProfileOptimistic: (patch: Partial<UserProfile>) => void;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (input: {
    username: string;
    displayName: string;
    email: string;
    password: string;
  }) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const googleProvider = new GoogleAuthProvider();
const PROFILE_CACHE_PREFIX = "flux-profile-cache-v1-";
const LAST_PROFILE_KEY = "flux-profile-cache-v1-last";

function cacheKey(uid: string): string {
  return `${PROFILE_CACHE_PREFIX}${uid}`;
}

function isCompletedProfile(profile: UserProfile | null): boolean {
  return Boolean(profile && (profile.onboardingComplete || String(profile.username || "").trim()));
}

function readCachedProfile(uid: string): UserProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const parsed = JSON.parse(localStorage.getItem(cacheKey(uid)) || "null") as UserProfile | null;
    return parsed?.uid === uid ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedProfile(profile: UserProfile | null): void {
  if (typeof window === "undefined" || !profile) return;
  try {
    localStorage.setItem(cacheKey(profile.uid), JSON.stringify(profile));
    // Snapshot of the last signed-in account so a refresh can paint the real
    // account immediately instead of a generic placeholder while Firebase
    // auth resolves. Cleared on sign-out; replaced once auth confirms.
    localStorage.setItem(LAST_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Private browsing and full storage should not break authentication.
  }
  // Completion is monotonic. Once Flux has ever observed this UID as fully
  // onboarded, no stale Firebase/local cache may downgrade it back to setup.
  if (isCompletedProfile(profile)) markStickyOnboardingComplete(profile.uid);
}

async function withTimeout<T>(promise: Promise<T>, milliseconds: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), milliseconds);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const applyProfile = useCallback((next: UserProfile | null) => {
    setProfile(next);
    writeCachedProfile(next);
  }, []);

  const loadInflight = useMemo(
    () => new Map<string, Promise<UserProfile>>(),
    []
  );
  const loadProfile = useCallback(async (u: User) => {
    const existing = loadInflight.get(u.uid);
    if (existing) return existing;
    const promise = withTimeout(
      ensureUserDocument(u.uid, u.email || "", u.displayName, u.photoURL).then(healGameIdentity),
      8_000,
      "Profile loading timed out"
    ).finally(() => loadInflight.delete(u.uid));
    loadInflight.set(u.uid, promise);
    return promise;
  }, [loadInflight]);

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    const fresh = await loadProfile(user);
    applyProfile(fresh);
  }, [applyProfile, loadProfile, user]);

  const updateProfileOptimistic = useCallback((patch: Partial<UserProfile>) => {
    setProfile((current) => {
      if (!current) return current;
      const next = { ...current, ...patch };
      writeCachedProfile(next);
      return next;
    });
  }, []);

  useEffect(() => {
    // Paint the last signed-in account instantly on refresh; onAuthStateChanged
    // below confirms/replaces it (and clears it if actually signed out).
    try {
      const snap = JSON.parse(localStorage.getItem(LAST_PROFILE_KEY) || "null") as UserProfile | null;
      if (snap?.uid) {
        // Overlay linked game identity instantly: a cached placeholder
        // profile (fluxrec-{id} / @user / default avatar) must never paint
        // on refresh. Stored game snapshot is the real account.
        void import("@/services/fluxrec-pairing").then(({ readStoredFluxAccount, gameAvatarUrl }) => {
          const linked = readStoredFluxAccount();
          const healed = linked?.username ? { ...snap, username: linked.username,
            displayName: linked.displayName || linked.username,
            avatarUrl: gameAvatarUrl(linked.profileImage) || snap.avatarUrl,
            fluxRecAccountId: linked.accountId, onboardingComplete: true } : snap;
          if (healed.username) { setProfile((cur) => cur ?? healed); writeCachedProfile(healed); }
        }).catch(() => { if (snap.username) setProfile((cur) => cur ?? snap); });
      }
    } catch { /* ignore */ }
    if (!isFirebaseConfigured) {
      setLoading(false);
      return;
    }

    const unsub = onAuthStateChanged(auth, async (u) => {
      // Rakazo's public workspace may use an invisible anonymous Firebase
      // token for rate-limited AskAI calls. It is not a Flux account and must
      // never create a profile or trigger onboarding.
      if (u?.isAnonymous) {
        setUser(null);
        setProfile(null);
        setLoading(false);
        return;
      }
      setUser(u);
      if (u && !u.isAnonymous) {
        // Permanent connection: signed in = connected to Flux Rec, instantly
        // and silently (no Connect step, ever). Fire-and-forget; the cached
        // account already paints Connected while this validates/re-issues.
        // One shared ensure via refreshFluxLink (it validates/re-issues
        // and publishes). Calling ensureFluxConnection first as well used
        // to burn a second /me on every refresh.
        void (async () => {
          try {
            const [{ refreshFluxLink }, pairing] = await Promise.all([
              import("@/hooks/use-flux-link"), import("@/services/fluxrec-pairing"),
            ]);
            refreshFluxLink();
            const linked = await pairing.ensureFluxConnection();
            if (!linked?.username) return;
            const avatarUrl = pairing.gameAvatarUrl(linked.profileImage);
            // Identity sync runs HERE on login/refresh, on every page —
            // previously only the Flux Rec page synced avatar + refreshed
            // profile, so home showed fluxrec-{id}/@user until visiting it.
            setProfile((cur) => {
              if (!cur || cur.uid !== u.uid) return cur;
              const next = { ...cur, username: linked.username,
                displayName: linked.displayName || linked.username,
                avatarUrl: avatarUrl || cur.avatarUrl,
                fluxRecAccountId: linked.accountId, onboardingComplete: true };
              writeCachedProfile(next); return next;
            });
            const { doc, setDoc } = await import("firebase/firestore");
            const { db } = await import("@/lib/firebase");
            await setDoc(doc(db, "users", u.uid), {
              username: linked.username,
              displayName: linked.displayName || linked.username,
              ...(avatarUrl ? { avatarUrl } : {}),
              fluxRecAccountId: linked.accountId, onboardingComplete: true,
            }, { merge: true }).catch(() => undefined);
            await setDoc(doc(db, "usernames", linked.username.toLowerCase()),
              { uid: u.uid }, { merge: true }).catch(() => undefined);
          } catch { /* transient: cached identity already paints */ }
        })();
      }
      if (!u) {
        try { localStorage.removeItem(LAST_PROFILE_KEY); } catch { /* ignore */ }
        setProfile(null);
        setLoading(false);
        return;
      }

      const cached = readCachedProfile(u.uid);
      const cachedCompleted = isCompletedProfile(cached);

      if (cached) {
        applyProfile(cached);
        if (cachedCompleted) setLoading(false);
      } else {
        setProfile(null);
      }

      try {
        const ensured = await loadProfile(u);
        // Never downgrade a good cached identity with an empty-username
        // doc (pre-sync race): keep cached username/avatar/displayName.
        const merged = ensured.username || !cached?.username
          ? ensured
          : { ...ensured, username: cached.username,
              displayName: ensured.displayName || cached.displayName,
              avatarUrl: ensured.avatarUrl || cached.avatarUrl,
              onboardingComplete: true };
        applyProfile(merged);
        if (isCompletedProfile(ensured)) clearOnboardingPending(u.uid);
      } catch (error) {
        console.error("Failed to load profile", error);
        if (cachedCompleted && cached) applyProfile(cached);
        else setProfile(null);
      } finally {
        setLoading(false);
      }
    }, (error) => {
      console.error("Firebase auth state failed", error);
      setLoading(false);
    });

    return () => unsub();
  }, [applyProfile, loadProfile]);

  useEffect(() => {
    if (!user) return;
    const touch = () => {
      if (document.visibilityState === "visible") void touchUserPresence(user.uid).catch(() => undefined);
    };
    touch();
    const interval = window.setInterval(touch, 60_000);
    document.addEventListener("visibilitychange", touch);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", touch);
    };
  }, [user]);

  // Sign-in accepts a username OR an email.
  //
  // A username is your Flux Rec account: the game username + password sign
  // you straight in, fully synced (profile picture, rooms, photos, shop) —
  // no separate Flux account and no connect step. Only if the game
  // credentials don't match do we fall back to a Flux-native account with
  // that username (resolved to its email for Firebase Auth).
  const signIn = useCallback(async (identifier: string, password: string) => {
    if (!isFirebaseConfigured) throw new Error("Sign-in is not available right now. Try again in a bit.");
    const id = identifier.trim();

    if (!id.includes("@")) {
      try {
        const { signInWithFluxRecAccount, storeFluxToken } = await import(
          "@/services/fluxrec-pairing"
        );
        const result = await signInWithFluxRecAccount(id, password);
        storeFluxToken(result.sessionToken);
        // Navigate on auth, not on sync: seed the exact-case game identity
        // now, let the auth listener's deduped profile load reconcile in
        // the background.
        if (auth.currentUser) {
          const cached = readCachedProfile(auth.currentUser.uid);
          if (cached) {
            const { gameAvatarUrl } = await import("@/services/fluxrec-pairing");
            applyProfile({
              ...cached,
              username: result.account.username,
              displayName: result.account.displayName || cached.displayName,
              avatarUrl: gameAvatarUrl(result.account.profileImage) || cached.avatarUrl,
              fluxRecAccountId: result.account.accountId,
              onboardingComplete: true,
            });
          }
          void loadProfile(auth.currentUser)
            .then((fresh) =>
              applyProfile(fresh.username ? fresh : {
                ...fresh, username: result.account.username,
                displayName: fresh.displayName || result.account.displayName,
                onboardingComplete: true })
            )
            .catch(() => undefined);
        }
        const { refreshFluxLink } = await import("@/hooks/use-flux-link");
        refreshFluxLink();
        return;
      } catch (error) {
        // Game credentials didn't match (or the function is unreachable):
        // fall through to the Flux-native username sign-in below. A wrong
        // password for both still ends in the same friendly error.
        const code = String((error as { code?: string })?.code || "");
        if (code === "functions/resource-exhausted") throw error;
      }
      const fluxProfile = await getUserByUsername(id).catch(() => null);
      if (!fluxProfile?.email) throw new Error("auth/user-not-found");
      await signInWithEmailAndPassword(auth, fluxProfile.email, password);
      const { refreshFluxLink } = await import("@/hooks/use-flux-link");
      refreshFluxLink();
      return;
    }

    await signInWithEmailAndPassword(auth, id, password);
    const { refreshFluxLink } = await import("@/hooks/use-flux-link");
    refreshFluxLink();
  }, [applyProfile, loadProfile]);

  // Website signup creates the Flux Rec game account itself (single auth
  // source) — username/display name/email/password, NO birthday on website
  // — then signs in with those same credentials. In the game,
  // username/password fields are skipped; birthday (game only) + avatar
  // customisation + Orientation remain.
  const signUp = useCallback(
    async (input: {
      username: string;
      displayName: string;
      email: string;
      password: string;
      }) => {
      if (!isFirebaseConfigured) throw new Error("Sign-in is not available right now. Try again in a bit.");
      const { signUpFluxRecAccount, signInWithFluxRecAccount, storeFluxToken } = await import(
        "@/services/fluxrec-pairing"
      );
      const created = await signUpFluxRecAccount(input);
      storeFluxToken(created.token);
      const result = await signInWithFluxRecAccount(input.username, input.password);
      storeFluxToken(result.sessionToken);
      if (auth.currentUser) {
        markOnboardingPending(auth.currentUser.uid);
        const { doc, setDoc } = await import("firebase/firestore");
        const { db } = await import("@/lib/firebase");
        await setDoc(
          doc(db, "users", auth.currentUser.uid),
          {
            email: input.email,
            displayName: input.displayName,
            username: created.username,
            isJunior: created.isJunior === true,
            fluxRecAccountId: created.accountId,
            setupAvatarComplete: false,
            onboardingComplete: false,
          },
          { merge: true }
        ).catch(() => {});
        const fresh = await loadProfile(auth.currentUser).catch(() => null);
        if (fresh) applyProfile(fresh);
      }
      const { refreshFluxLink } = await import("@/hooks/use-flux-link");
      refreshFluxLink();
    },
    [applyProfile, loadProfile]
  );

  const signInWithGoogle = useCallback(async () => {
    if (!isFirebaseConfigured) throw new Error("Sign-in is not available right now. Try again in a bit.");
    const result = await signInWithPopup(auth, googleProvider);
    if (getAdditionalUserInfo(result)?.isNewUser) markOnboardingPending(result.user.uid);
    await ensureUserDocument(result.user.uid, result.user.email || "", result.user.displayName, result.user.photoURL);
    const { refreshFluxLink } = await import("@/hooks/use-flux-link");
    refreshFluxLink();
  }, []);

  const signOut = useCallback(async () => {
    // Instant sign-out: clear local identity and let callers navigate now;
    // Firebase sign-out finishes in the background. Never call
    // refreshFluxLink here — with Firebase still signed in it would
    // silently re-issue the Flux Rec session being cleared.
    const uid = user?.uid;
    setUser(null);
    setProfile(null);
    setLoading(false);
    if (typeof window !== "undefined") {
      try {
        if (uid) localStorage.removeItem(cacheKey(uid));
        localStorage.removeItem(LAST_PROFILE_KEY);
        localStorage.setItem("flux-signed-out-at", String(Date.now()));
      } catch { /* ignore */ }
    }
    void (async () => {
      try {
        const { clearStoredFluxToken, clearStoredFluxAccount } = await import(
          "@/services/fluxrec-pairing"
        );
        clearStoredFluxToken();
        clearStoredFluxAccount();
        const { clearFluxLink } = await import("@/hooks/use-flux-link");
        clearFluxLink();
      } catch { /* ignore */ }
      if (isFirebaseConfigured) {
        await firebaseSignOut(auth).catch(() => undefined);
      }
    })();
  }, [user]);

  const value = useMemo(() => ({
    user,
    profile,
    loading,
    refreshProfile,
    updateProfileOptimistic,
    signIn,
    signUp,
    signInWithGoogle,
    signOut,
  }), [user, profile, loading, refreshProfile, updateProfileOptimistic, signIn, signUp, signInWithGoogle, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
