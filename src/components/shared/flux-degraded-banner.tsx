"use client";

import { useEffect, useState } from "react";
import {
  FLUX_DEGRADED_EVENT,
  getDegradedState,
  type DegradedState,
} from "@/services/flux-fallback";

/**
 * Honest outage banner: when the Flux Rec game backend (Cloudflare) is
 * quota-limited/down, game-linked data comes from the backup server
 * (source "cmo") or the last saved copy (source "cache"). Posts, feed
 * and chat run on Firestore and keep working — say so, and say queued
 * changes will sync, instead of silently showing stale data as live.
 */
export function FluxDegradedBanner() {
  const [state, setState] = useState<DegradedState>({
    degraded: false,
    until: 0,
    queuedWrites: 0,
    source: null,
  });

  useEffect(() => {
    const refresh = () => setState(getDegradedState());
    refresh();
    window.addEventListener(FLUX_DEGRADED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    const timer = window.setInterval(refresh, 30_000);
    return () => {
      window.removeEventListener(FLUX_DEGRADED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
      window.clearInterval(timer);
    };
  }, []);

  // Backup-server (CMO) service is live data — no popup. Banner only
  // when showing the last saved copy or writes are queued to sync.
  if (state.source === "cmo" && state.queuedWrites === 0) return null;
  if (!state.degraded && state.queuedWrites === 0) return null;

  return (
    <div
      role="status"
      style={{
        position: "fixed",
        left: "50%",
        transform: "translateX(-50%)",
        top: "calc(env(safe-area-inset-top, 0px) + 12px)",
        zIndex: 200,
        maxWidth: "min(92vw, 560px)",
        padding: "10px 14px",
        borderRadius: 14,
        background: "rgba(17, 24, 39, 0.92)",
        color: "#f9fafb",
        fontSize: 13,
        lineHeight: 1.45,
        boxShadow: "0 8px 28px rgba(0,0,0,0.35)",
        textAlign: "center",
      }}
    >
      {"Flux Rec game servers are busy right now — rooms and profile below are your last saved copy. Posts and chat still work."}
      {state.queuedWrites > 0
        ? ` ${state.queuedWrites} change${state.queuedWrites === 1 ? "" : "s"} will sync automatically.`
        : ""}
    </div>
  );
}
