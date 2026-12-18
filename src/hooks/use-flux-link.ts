"use client";

import { useEffect, useState } from "react";
import {
  ensureFluxConnection,
  readStoredFluxAccount,
  type FluxSocialLinkedAccount,
} from "@/services/fluxrec-pairing";

/**
 * The linked Flux Rec game account for this browser, or null when not linked.
 * Module-cached so the sidebar, drawer and admin page share one /me call.
 * The game account's developer/moderator role is what grants Flux admin UI
 * when the Flux profile itself isn't the owner account.
 */

let cached: FluxSocialLinkedAccount | null | undefined;
let inflight: Promise<FluxSocialLinkedAccount | null> | null = null;
const listeners = new Set<(account: FluxSocialLinkedAccount | null) => void>();

function publish(account: FluxSocialLinkedAccount | null) {
  cached = account;
  for (const listener of listeners) listener(account);
}

async function loadLinkedAccount(): Promise<FluxSocialLinkedAccount | null> {
  // Signed in = connected. ensureFluxConnection validates/re-issues the
  // session silently; transient errors keep the cached account.
  return ensureFluxConnection();
}

/** Re-read the link state (after linking/unlinking elsewhere). */
export function refreshFluxLink(): void {
  inflight = loadLinkedAccount().then((account) => {
    publish(account);
    return account;
  });
}

export function useFluxLink(): FluxSocialLinkedAccount | null {
  const [linked, setLinked] = useState<FluxSocialLinkedAccount | null>(
    () => cached ?? readStoredFluxAccount()
  );

  useEffect(() => {
    const listener = (account: FluxSocialLinkedAccount | null) => setLinked(account);
    listeners.add(listener);
    if (cached === undefined && !inflight) refreshFluxLink();
    else if (cached !== undefined) setLinked(cached);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return linked;
}
