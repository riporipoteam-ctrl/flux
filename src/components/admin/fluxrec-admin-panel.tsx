"use client";

import { useState } from "react";
import { Ban, Coins, Crown, Gamepad2, Loader2, Rocket, Search, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  banGamePlayer,
  grantGameTokens,
  grantRoomBoosts,
  liftGameBan,
  searchGamePlayers,
  setGamePlus,
  type GamePlayer,
} from "@/services/fluxrec-admin";

const BAN_DURATIONS: Array<{ label: string; minutes: number }> = [
  { label: "1 hour", minutes: 60 },
  { label: "1 day", minutes: 60 * 24 },
  { label: "7 days", minutes: 60 * 24 * 7 },
  { label: "30 days", minutes: 60 * 24 * 30 },
  { label: "Permanent", minutes: 0 },
];

export default function FluxRecAdminPanel() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GamePlayer[]>([]);
  const [selected, setSelected] = useState<GamePlayer | null>(null);
  const [tokens, setTokens] = useState("1000");
  const [boosts, setBoosts] = useState("3");
  const [months, setMonths] = useState("1");
  const [reason, setReason] = useState("");
  const [duration, setDuration] = useState(60 * 24);
  const [voiceBan, setVoiceBan] = useState(false);
  const [working, setWorking] = useState<string | null>(null);

  const run = async (key: string, action: () => Promise<unknown>, success: string) => {
    setWorking(key);
    try {
      await action();
      toast.success(success);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Admin action failed");
    } finally {
      setWorking(null);
    }
  };

  const search = async () => {
    if (!query.trim()) return;
    setWorking("search");
    try {
      const data = await searchGamePlayers(query.trim());
      setResults(data.players ?? []);
      if (!data.players?.length) toast.error("No Flux Rec player found");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Search failed");
    } finally {
      setWorking(null);
    }
  };

  const name = selected?.username ?? "";

  return (
    <section className="fluxrec-admin">
      <div className="fluxrec-admin-head">
        <span className="fluxrec-admin-icon"><Gamepad2 className="h-6 w-6" /></span>
        <div>
          <h2>Flux Rec game admin</h2>
          <p>Grant tokens, room boosts and Flux Rec+ — or ban a player. Bans kick them to their dorm and show the ban message in-game with your reason and duration.</p>
        </div>
      </div>

      <div className="fluxrec-admin-search">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void search()}
          placeholder="Search Flux Rec username…"
          className="h-12 rounded-2xl"
        />
        <Button onClick={() => void search()} disabled={working !== null} className="h-12 rounded-2xl font-black">
          {working === "search" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          Search
        </Button>
      </div>

      {results.length ? (
        <div className="fluxrec-admin-results">
          {results.map((p) => (
            <button
              key={p.accountId}
              type="button"
              onClick={() => setSelected(p)}
              className={selected?.accountId === p.accountId ? "is-selected" : ""}
            >
              <strong>{p.displayName || p.username}</strong>
              <span>@{p.username} · #{p.accountId}{p.isDeveloper ? " · developer" : ""}{p.isModerator ? " · moderator" : ""}</span>
            </button>
          ))}
        </div>
      ) : null}

      {selected ? (
        <div className="fluxrec-admin-grid">
          <article>
            <h3><Coins className="h-5 w-5" /> Game tokens</h3>
            <p>Give @{name} in-game tokens, synced instantly.</p>
            <div className="fluxrec-admin-row">
              <Input type="number" value={tokens} onChange={(e) => setTokens(e.target.value)} className="h-11 rounded-full" />
              <Button disabled={working !== null} className="rounded-full font-black"
                onClick={() => void run("tokens", () => grantGameTokens(name, Number(tokens) || 0), `${tokens} tokens sent to @${name}`)}>
                Give tokens
              </Button>
            </div>
          </article>

          <article>
            <h3><Rocket className="h-5 w-5" /> Room boosts</h3>
            <p>Room Boost consumables for @{name}&apos;s rooms.</p>
            <div className="fluxrec-admin-row">
              <Input type="number" value={boosts} onChange={(e) => setBoosts(e.target.value)} className="h-11 rounded-full" />
              <Button disabled={working !== null} className="rounded-full font-black"
                onClick={() => void run("boosts", () => grantRoomBoosts(name, Number(boosts) || 0), `${boosts} boosts sent to @${name}`)}>
                Give boosts
              </Button>
            </div>
          </article>

          <article>
            <h3><Crown className="h-5 w-5" /> Flux Rec+</h3>
            <p>Months of Plus (0 = forever, -1 = remove).</p>
            <div className="fluxrec-admin-row">
              <Input type="number" value={months} onChange={(e) => setMonths(e.target.value)} className="h-11 rounded-full" />
              <Button disabled={working !== null} className="rounded-full font-black"
                onClick={() => void run("plus", () => setGamePlus(name, Number(months) || 0), `Flux Rec+ updated for @${name}`)}>
                Set Plus
              </Button>
            </div>
          </article>

          <article className="is-danger">
            <h3><Ban className="h-5 w-5" /> Ban from Flux Rec</h3>
            <p>Online players are sent to their dorm and shown this reason in the watch UI.</p>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ban reason (shown to the player)" className="h-11 rounded-2xl" />
            <div className="fluxrec-admin-durations">
              {BAN_DURATIONS.map((d) => (
                <button key={d.label} type="button" className={duration === d.minutes ? "is-selected" : ""}
                  onClick={() => setDuration(d.minutes)}>{d.label}</button>
              ))}
            </div>
            <label className="fluxrec-admin-check">
              <input type="checkbox" checked={voiceBan} onChange={(e) => setVoiceBan(e.target.checked)} />
              Also voice-ban
            </label>
            <div className="fluxrec-admin-row">
              <Button variant="destructive" disabled={working !== null || !reason.trim()} className="rounded-full font-black"
                onClick={() => {
                  if (window.confirm(`Ban @${name}? They will be kicked to their dorm with this reason shown.`))
                    void run("ban", () => banGamePlayer(name, reason.trim(), duration, voiceBan), `@${name} banned`);
                }}>
                <Ban className="h-4 w-4" /> Ban player
              </Button>
              <Button variant="outline" disabled={working !== null} className="rounded-full"
                onClick={() => void run("unban", () => liftGameBan(name), `Ban lifted for @${name}`)}>
                <UserCheck className="h-4 w-4" /> Lift ban
              </Button>
            </div>
          </article>
        </div>
      ) : (
        <p className="fluxrec-admin-empty">Search a player to grant tokens, boosts, Plus — or ban them.</p>
      )}
    </section>
  );
}
