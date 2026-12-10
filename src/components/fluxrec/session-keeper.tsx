"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "@/contexts/auth-context";
import { useFluxRecSession } from "@/hooks/use-fluxrec-session";
import { startSessionKeeper } from "@/services/fluxrec-account";
import { syncPublicGamePhotos } from "@/services/fluxrec-bridge";

/** Keeps the game session fresh and posts the owner's new public game photos once per session load. */
export function FluxRecSessionKeeper() {
  const { user, profile } = useAuth();
  const session = useFluxRecSession();
  const synced = useRef<string | null>(null);

  useEffect(() => {
    startSessionKeeper();
  }, []);

  useEffect(() => {
    if (!user || !session || !profile) return;
    if (profile.gameAccountId !== session.account.accountId) return;
    const key = `${user.uid}:${session.account.accountId}`;
    if (synced.current === key) return;
    synced.current = key;
    void syncPublicGamePhotos(user.uid);
  }, [user, profile, session]);

  return null;
}
