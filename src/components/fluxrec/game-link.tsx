"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/auth-context";
import { useFluxRecSession } from "@/hooks/use-fluxrec-session";
import { clearSession, loginGame, FluxRecApiError } from "@/services/fluxrec-account";
import { linkGameAccountToUser } from "@/services/fluxrec-bridge";

/** True when the signed-in Flux user has a live game session for their linked account. */
export function useLinkedGame() {
  const { profile } = useAuth();
  const session = useFluxRecSession();
  const linked = Boolean(session && profile && profile.gameAccountId === session.account.accountId);
  return { session: linked ? session : null, linked, gameUsername: profile?.gameUsername || null };
}

/** Username + password form that logs into Flux Rec and links it to the signed-in Flux user. */
export function GameLinkForm({ onLinked, compact }: { onLinked?: () => void; compact?: boolean }) {
  const { user, profile, refreshProfile } = useAuth();
  const [username, setUsername] = useState(profile?.gameUsername || "");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      const session = await loginGame(username, password);
      try {
        await linkGameAccountToUser(user.uid, session);
      } catch (err) {
        clearSession();
        throw err;
      }
      await refreshProfile().catch(() => undefined);
      toast.success(`Linked Flux Rec account @${session.account.username}`);
      setPassword("");
      onLinked?.();
    } catch (err) {
      setError(err instanceof FluxRecApiError ? err.message : "Couldn't link your Flux Rec account. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={compact ? "flex flex-col gap-2" : "flex flex-col gap-3"}>
      <input className="fluxrec-input" placeholder="Flux Rec username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required minLength={3} disabled={busy} />
      <input className="fluxrec-input" type="password" placeholder="Password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required disabled={busy} />
      {error ? <p className="text-sm text-red-500" role="alert">{error}</p> : null}
      <button type="submit" className="fluxrec-btn" disabled={busy || !user}>{busy ? "Linking…" : profile?.gameAccountId ? "Log in to Flux Rec" : "Link Flux Rec account"}</button>
    </form>
  );
}
