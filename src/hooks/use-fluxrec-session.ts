"use client";

import { useEffect, useState } from "react";
import { getStoredSession, onSessionChange, type FluxRecSession } from "@/services/fluxrec-account";

/** The stored Flux Rec game session (null when not logged into a game account). */
export function useFluxRecSession(): FluxRecSession | null {
  const [session, setSession] = useState<FluxRecSession | null>(null);
  useEffect(() => {
    setSession(getStoredSession());
    return onSessionChange(() => setSession(getStoredSession()));
  }, []);
  return session;
}
