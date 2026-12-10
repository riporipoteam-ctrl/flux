"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Gamepad2, Users } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { claimChallenge, getChallenges, FluxRecApiError, type Challenge } from "@/services/fluxrec-account";
import { GameLinkForm, useLinkedGame } from "@/components/fluxrec/game-link";

function countdown(to: string, now: number): string {
  const ms = Math.max(0, new Date(to).getTime() - now);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${h}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
}

export function DailyChallenges() {
  const { user } = useAuth();
  const { linked, session } = useLinkedGame();
  const [list, setList] = useState<Challenge[]>([]);
  const [resetsAt, setResetsAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    if (!linked) return;
    setError(null);
    try {
      const r = await getChallenges();
      setList(r.challenges || []);
      setResetsAt(r.resetsAt);
    } catch (e) {
      setError(e instanceof FluxRecApiError ? e.message : "Challenges are offline right now.");
    }
  }, [linked]);

  useEffect(() => {
    void load();
  }, [load, session?.account.accountId]);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (resetsAt && now >= new Date(resetsAt).getTime() + 2000) {
      setResetsAt(null);
      void load();
    }
  }, [now, resetsAt, load]);

  const claim = async (c: Challenge) => {
    setClaiming(c.id);
    try {
      const r = await claimChallenge(c.id);
      setList((l) => l.map((x) => (x.id === c.id ? { ...x, claimed: true, claimable: false } : x)));
      toast.success(`+${r.reward} Flux Tokens`, { description: `Balance: ${r.wallet.tokens.toLocaleString()}` });
    } catch (e) {
      toast.error(e instanceof FluxRecApiError ? e.message : "Couldn't claim. Try again.");
    } finally {
      setClaiming(null);
    }
  };

  const row = (c: Challenge) => {
    const pct = c.goal > 0 ? Math.min(100, Math.round((c.progress / c.goal) * 100)) : 0;
    return (
      <div key={c.id} className="fluxrec-card">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-black">{c.title}</p>
            <p className="fluxrec-muted">{c.description}</p>
          </div>
          <span className="fluxrec-badge shrink-0">+{c.reward}</span>
        </div>
        <div className="fluxrec-progress" aria-label={`${c.progress} of ${c.goal}`}><span style={{ width: `${pct}%` }} /></div>
        <div className="flex items-center justify-between gap-3">
          <span className="fluxrec-muted">{Math.min(c.progress, c.goal)} / {c.goal}</span>
          <button type="button" className="fluxrec-btn" disabled={!c.claimable || c.claimed || claiming !== null} onClick={() => void claim(c)}>
            {c.claimed ? "Claimed" : claiming === c.id ? "Claiming…" : "Claim"}
          </button>
        </div>
      </div>
    );
  };

  const game = list.filter((c) => c.source === "game");
  const social = list.filter((c) => c.source === "social");

  return (
    <div>
      <section className="fluxrec-hero">
        <p className="fluxrec-eyebrow">Daily challenges</p>
        <h1>Earn Flux Tokens</h1>
        <p>{resetsAt ? `New challenges in ${countdown(resetsAt, now)}` : "Six new challenges every day: three in game, three on Flux."}</p>
      </section>

      {!linked ? (
        <div className="fluxrec-card mx-4 mb-4">
          <p className="font-bold">Link your Flux Rec account to see your challenges</p>
          {user ? <GameLinkForm compact /> : <Link href="/login?next=/rewards" className="fluxrec-btn text-center">Log in</Link>}
        </div>
      ) : null}
      {error ? (
        <div className="fluxrec-card mx-4 mb-4">
          <p>{error}</p>
          <button type="button" className="fluxrec-btn is-ghost" onClick={() => void load()}>Retry</button>
        </div>
      ) : null}

      {game.length ? (
        <>
          <h2 className="fluxrec-section-title flex items-center gap-2"><Gamepad2 className="h-5 w-5" /> In Flux Rec</h2>
          <div className="fluxrec-grid">{game.map(row)}</div>
        </>
      ) : null}
      {social.length ? (
        <>
          <h2 className="fluxrec-section-title flex items-center gap-2"><Users className="h-5 w-5" /> On Flux</h2>
          <div className="fluxrec-grid">{social.map(row)}</div>
        </>
      ) : null}
    </div>
  );
}
