"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import { ChevronDown, Eye, EyeOff, Gamepad2, Loader2 } from "lucide-react";
import { loginGame, registerGame, FluxRecApiError } from "@/services/fluxrec-account";
import { signInFirebaseWithGameSession } from "@/services/fluxrec-bridge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/auth-context";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { safeInternalPath } from "@/lib/routes";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const { signIn, signUp, signInWithGoogle } = useAuth();
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const [authError, setAuthError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [nextQuery, setNextQuery] = useState("");
  const [gameUser, setGameUser] = useState("");
  const [gamePass, setGamePass] = useState("");
  const [gameName, setGameName] = useState("");
  const [gameLoading, setGameLoading] = useState(false);
  const [showOther, setShowOther] = useState(false);

  useEffect(() => {
    const next = safeInternalPath(new URLSearchParams(window.location.search).get("next"));
    setNextQuery(next ? `?next=${encodeURIComponent(next)}` : "");
  }, []);

  const returnAfterAuth = () =>
    safeInternalPath(new URLSearchParams(window.location.search).get("next")) || "/home";

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setLoading(true);
    try {
      if (mode === "login") {
        await signIn(email, password);
      } else {
        if (!displayName.trim()) {
          toast.error("Please enter your name");
          setLoading(false);
          return;
        }
        await signUp(email, password, displayName.trim());
      }
      toast.success(mode === "login" ? "Welcome back" : "Account created");
      router.replace(returnAfterAuth());
    } catch (err: unknown) {
      setAuthError(friendlyAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const onGameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setGameLoading(true);
    try {
      const session = mode === "login"
        ? await loginGame(gameUser, gamePass)
        : await registerGame(gameUser, gamePass, gameName || gameUser);
      await signInFirebaseWithGameSession(session);
      if (mode === "signup" || session.newAccount) {
        toast.success("Flux Rec account created", { description: "Install Flux Rec and log in with this username and password to finish your avatar and the tutorial.", duration: 15000 });
      } else {
        toast.success("Welcome back");
      }
      router.replace(returnAfterAuth());
    } catch (err: unknown) {
      setAuthError(err instanceof FluxRecApiError ? err.message : friendlyAuthError(err));
    } finally {
      setGameLoading(false);
    }
  };

  const onGoogle = async () => {
    setAuthError(null);
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
      toast.success("Signed in with Google");
      router.replace(returnAfterAuth());
    } catch (err: unknown) {
      setAuthError(friendlyAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const isSignup = mode === "signup";

  return (
    <div className="w-full flux-auth-form">
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.05 }}
        className="flux-auth-form-heading"
      >
        <span className="flux-auth-eyebrow">
          {isSignup ? "Welcome to Flux" : "Welcome back"}
        </span>
        <h1 className="flux-auth-title">
          {isSignup ? "Join Flux." : "Sign in to Flux."}
        </h1>
        <p className="flux-auth-subtitle">
          {isSignup
            ? "One account for Flux and Flux Rec."
            : "Sign in with your Flux Rec account."}
        </p>
      </motion.div>

      <motion.div
        initial={reducedMotion ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.12 }}
        className="mt-8"
      >
        {authError ? (
          <div className="flux-auth-error" role="alert">
            {authError}
          </div>
        ) : null}
        <form onSubmit={onGameSubmit} className="space-y-4">
          <p className="fluxrec-form-hint"><Gamepad2 className="h-4 w-4" /> {isSignup ? "Create your Flux Rec account" : "Use your Flux Rec account"}</p>
          {isSignup ? (
            <div>
              <label className="flux-field-label" htmlFor="game-name">Display name</label>
              <Input id="game-name" value={gameName} onChange={(e) => setGameName(e.target.value)} placeholder="Display name" autoComplete="nickname" disabled={gameLoading} className="flux-auth-input h-13 rounded-2xl px-5 py-3.5 text-[15px]" />
            </div>
          ) : null}
          <div>
            <label className="flux-field-label" htmlFor="game-user">Flux Rec username</label>
            <Input id="game-user" value={gameUser} onChange={(e) => setGameUser(e.target.value)} placeholder="username" autoComplete="username" required minLength={3} disabled={gameLoading} className="flux-auth-input h-13 rounded-2xl px-5 py-3.5 text-[15px]" />
          </div>
          <div>
            <label className="flux-field-label" htmlFor="game-pass">Password</label>
            <Input id="game-pass" type={showPassword ? "text" : "password"} value={gamePass} onChange={(e) => setGamePass(e.target.value)} placeholder="Password" autoComplete={isSignup ? "new-password" : "current-password"} required minLength={6} disabled={gameLoading} className="flux-auth-input h-13 rounded-2xl px-5 py-3.5 text-[15px]" />
          </div>
          <Button type="submit" size="lg" className="xxauth-submit flux-auth-submit" loading={gameLoading} disabled={gameLoading || loading || googleLoading}>
            {isSignup ? "Create Flux Rec account" : "Sign in"}
          </Button>
          {isSignup ? (
            <p className="fluxrec-note" role="note"><Gamepad2 className="h-4 w-4 shrink-0" /> <span>Install Flux Rec and log in with this username and password to finish your avatar and the tutorial.</span></p>
          ) : null}
        </form>

        <button type="button" className="fluxrec-other-toggle" onClick={() => setShowOther((v) => !v)} aria-expanded={showOther}>
          Other ways to sign in <ChevronDown className={cn("h-4 w-4 transition-transform", showOther && "rotate-180")} />
        </button>
        {showOther ? (
          <div className="mt-4">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="flux-auth-google"
              disabled={googleLoading || loading}
              onClick={onGoogle}
            >
              {googleLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <GoogleIcon />
              )}
              Continue with Google
            </Button>

            <div className="my-6 flex items-center gap-3">
              <Separator className="flex-1" />
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                or
              </span>
              <Separator className="flex-1" />
            </div>

            <form onSubmit={onSubmit} className="space-y-4">
              {isSignup ? (
                <div>
                  <label className="flux-field-label" htmlFor="name">
                    Your name
                  </label>
                  <Input
                    id="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Display name"
                    autoComplete="name"
                    required
                    disabled={loading}
                    className="flux-auth-input h-13 rounded-2xl px-5 py-3.5 text-[15px]"
                  />
                </div>
              ) : null}
              <div>
                <label className="flux-field-label" htmlFor="email">
                  Email address
                </label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                  disabled={loading}
                  className="flux-auth-input h-13 rounded-2xl px-5 py-3.5 text-[15px]"
                />
              </div>
              <div className="relative">
                <label className="flux-field-label" htmlFor="password">
                  Password
                </label>
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={isSignup ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  minLength={6}
                  required
                  disabled={loading}
                  className="flux-auth-input h-13 rounded-2xl px-5 py-3.5 pr-12 text-[15px]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  disabled={loading}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className={cn(
                    "flux-password-toggle absolute right-3 bottom-2 rounded-full p-1",
                    "text-muted-foreground transition-colors hover:text-foreground",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  )}
                >
                  {showPassword ? (
                    <EyeOff className="h-4.5 w-4.5" />
                  ) : (
                    <Eye className="h-4.5 w-4.5" />
                  )}
                </button>
              </div>

              <Button
                type="submit"
                size="lg"
                className="xxauth-submit flux-auth-submit"
                loading={loading}
                disabled={loading || googleLoading || gameLoading}
              >
                {isSignup ? "Create account" : "Sign in"}
              </Button>
            </form>
          </div>
        ) : null}

        <p className="flux-auth-switch">
          {isSignup ? (
            <>
              Already have an account?{" "}
              <Link
                href={`/login${nextQuery}`}
                className="font-bold text-primary hover:underline"
              >
                Sign in
              </Link>
            </>
          ) : (
            <>
              New to Flux?{" "}
              <Link
                href={`/signup${nextQuery}`}
                className="font-bold text-primary hover:underline"
              >
                Sign up
              </Link>
            </>
          )}
        </p>

        {isSignup ? (
          <p className="flux-auth-terms">
            By signing up, you agree to the Terms of Service and Privacy Policy.
          </p>
        ) : null}
      </motion.div>
    </div>
  );
}

function friendlyAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("auth/invalid-credential") || raw.includes("wrong-password"))
    return "Wrong email or password.";
  if (raw.includes("auth/operation-not-allowed"))
    return "Email sign-in is temporarily unavailable. Try Google sign-in or return later.";
  if (raw.includes("auth/invalid-api-key"))
    return "Sign-in is temporarily unavailable. Please try again later.";
  if (raw.includes("auth/invalid-email")) return "Enter a valid email address.";
  if (raw.includes("auth/too-many-requests"))
    return "Too many attempts. Wait a moment and try again.";
  if (raw.includes("auth/email-already-in-use"))
    return "That email is already registered. Try signing in.";
  if (raw.includes("auth/weak-password"))
    return "Password should be at least 6 characters.";
  if (raw.includes("auth/popup-closed-by-user"))
    return "Google sign-in was cancelled.";
  if (raw.includes("auth/network-request-failed"))
    return "Network error. Check your connection.";
  return raw.replace("Firebase: ", "").split("(")[0].trim() || "Auth failed";
}

function GoogleIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden>
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.9 3.4 14.7 2.4 12 2.4 6.9 2.4 2.8 6.5 2.8 11.6S6.9 20.8 12 20.8c6.9 0 8.4-4.8 8.4-7.3 0-.5 0-.8-.1-1.2H12z"
      />
    </svg>
  );
}
