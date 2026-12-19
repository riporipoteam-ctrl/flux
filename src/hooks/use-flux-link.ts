"use client";

import { useEffect, useState } from "react";
import {
  ensureFluxConnection,
  readStoredFluxAccount,
  readStoredFluxToken,
  type FluxSocialLinkedAccount,
} from "@/services/fluxrec-pairing";

/**
 * The linked Flux Rec game account for this browser, or null when not linked.
 * Module-cached so the sidebar, drawer and admin page share one /me call.
 *
 * Refresh-proofing (v26): a transient failure (quota 429, network, timeout)
 * must never poison the cache with null for the whole session. Null is only
 * published when there is genuinely no session to recover; otherwise we keep
 * painting the cached snapshot and retry with backoff, on tab focus, and
 * when the browser comes back online.
 */

let cached: FluxSocialLinkedAccount | null | undefined;
let inflight: Promise<FluxSocialLinkedAccount | null> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retryStep = 0;
const RETRY_DELAYS_MS = [5_000, 15_000, 45_000, 120_000];
const listeners = new Set<(account: FluxSocialLinkedAccount | null) => void>();

function publish(account: FluxSocialLinkedAccount | null) {
  cached = account;
  for (const listener of listeners) listener(account);
}

function scheduleRetry() {
  if (retryTimer || typeof window === "undefined") return;
  const delay = RETRY_DELAYS_MS[Math.min(retryStep, RETRY_DELAYS_MS.length - 1)];
  retryStep += 1;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    refreshFluxLink();
  }, delay);
}

async function loadLinkedAccount(): Promise<FluxSocialLinkedAccount | null> {
  // Signed in = connected. ensureFluxConnection validates/re-issues the
  // session silently; transient errors keep the cached account.
  const account = await ensureFluxConnection().catch(() => null);
  if (account) {
    retryStep = 0;
    return account;
  }
  // Null but a session token or snapshot exists = transient failure or
  // auth still restoring. Keep painting the snapshot and retry — never
  // flash "not connected" at a signed-in user.
  const snapshot = readStoredFluxAccount();
  if (snapshot || readStoredFluxToken()) {
    scheduleRetry();
    return snapshot;
  }
  return null;
}

/** Explicit sign-out: forget the linked account everywhere, immediately. */
export function clearFluxLink(): void {
  if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
  retryStep = 0;
  publish(null);
}

/** Re-read the link state (after linking/unlinking elsewhere). */
export function refreshFluxLink(): void {
  if (inflight) return;
  inflight = loadLinkedAccount()
    .then((account) => {
      // Never downgrade a known account to null on a transient failure.
      if (account || !cached) publish(account);
      return account;
    })
    .finally(() => {
      inflight = null;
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

    const onVisible = () => {
      if (document.visibilityState === "visible" && !cached) refreshFluxLink();
    };
    const onOnline = () => {
      if (!cached) refreshFluxLink();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    window.addEventListener("focus", onOnline);
    return () => {
      listeners.delete(listener);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", onOnline);
    };
  }, []);

  return linked;
}
