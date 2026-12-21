"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Cloud, Loader2, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  getCloudPlayStatus,
  startCloudPlay,
  stopCloudPlay,
  type CloudPlayStatus,
} from "@/services/fluxrec-admin";

/**
 * Play Flux Rec on cloud — owner-only.
 * Starts a remote session on Ripoyt's own Windows PC (self-hosted runner),
 * shows a loading screen while it boots, then embeds the live control view.
 * Polls every 8s only while starting, and stops at ready/failed/ended.
 */
export default function CloudPlayPanel() {
  const [state, setState] = useState<CloudPlayStatus>({ status: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const poll = useCallback(async () => {
    try {
      const s = await getCloudPlayStatus();
      setState(s);
      if (s.status === "starting") {
        timer.current = setTimeout(() => void poll(), 8000);
      }
    } catch {
      timer.current = setTimeout(() => void poll(), 15000);
    }
  }, []);

  useEffect(() => {
    void poll();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [poll]);

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const s = await startCloudPlay();
      setState(s);
      if (s.status === "starting") {
        timer.current = setTimeout(() => void poll(), 8000);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start cloud play");
      setState({ status: "idle" });
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    setBusy(true);
    try {
      await stopCloudPlay();
      setState({ status: "ended" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not stop session");
    } finally {
      setBusy(false);
    }
  };

  const viewUrl =
    state.status === "ready" && state.tunnelUrl
      ? `${state.tunnelUrl}/vnc.html?autoconnect=1&resize=scale&password=${encodeURIComponent(state.vncPassword ?? "")}`
      : null;

  return (
    <section className="mb-5 rounded-[28px] border border-black/7 bg-white p-5 dark:border-white/10 dark:bg-[#101114] sm:p-7">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-sky-500/12 text-sky-600">
          <Cloud className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-xl font-black">Play Flux Rec on cloud</h2>
          <p className="text-xs text-muted-foreground">
            Boots Flux Rec on your PC and streams control here. Session lasts up to 2 hours.
          </p>
        </div>
      </div>

      {error ? (
        <p className="mt-4 rounded-2xl bg-red-500/10 p-4 text-sm font-bold text-red-600">{error}</p>
      ) : null}

      {state.status === "starting" ? (
        <div className="mt-6 grid min-h-[320px] place-items-center rounded-2xl bg-muted/60 p-6 text-center">
          <div>
            <Loader2 className="mx-auto h-10 w-10 animate-spin text-sky-500" />
            <p className="mt-4 text-lg font-black">Starting your cloud computer…</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Waking your PC, launching Flux Rec, opening the stream. Usually 1–3 minutes.
            </p>
            <Button onClick={() => void stop()} disabled={busy} className="mt-5 rounded-full font-black">
              <Square className="h-4 w-4" /> Cancel
            </Button>
          </div>
        </div>
      ) : viewUrl ? (
        <div className="mt-6">
          <iframe
            title="Flux Rec cloud session"
            src={viewUrl}
            className="h-[70vh] w-full rounded-2xl border border-border bg-black"
            allow="fullscreen"
          />
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => void stop()} disabled={busy} className="rounded-full font-black">
              <Square className="h-4 w-4" /> End session
            </Button>
            <a
              href={viewUrl}
              target="_blank"
              rel="noreferrer"
              className="flex h-10 items-center rounded-full border border-border px-4 text-sm font-black hover:bg-muted"
            >
              Open full screen
            </a>
          </div>
        </div>
      ) : (
        <div className="mt-6">
          {state.status === "failed" || state.status === "expired" ? (
            <p className="mb-4 text-sm font-bold text-muted-foreground">
              Last session {state.status}. Your PC must be on with the cloud-play runner running.
            </p>
          ) : null}
          <Button onClick={() => void start()} disabled={busy} className="h-12 rounded-full px-6 font-black">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            Play Flux Rec on cloud
          </Button>
        </div>
      )}
    </section>
  );
}
