"use client";

import { useEffect, useState } from "react";
import { Ban, Coins, Crown, Gamepad2, ImagePlus, Loader2, Megaphone, Rocket, Search, Trash2, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  banGamePlayer,
  grantGameTokens,
  grantRoomBoosts,
  liftGameBan,
  listBanAppeals,
  type BanAppeal,
  deleteLoadingScreen,
  listLoadingScreens,
  publishLoadingScreen,
  searchGamePlayers,
  setGamePlus,
  toggleLoadingScreen,
  type LoadingScreen,
  type LoadingScreenDuration,
  type GamePlayer,
  deleteAnnouncement,
  listAnnouncements,
  publishAnnouncement,
  type OfficialAnnouncement,
} from "@/services/fluxrec-admin";

const SCREEN_DURATIONS: Array<{ label: string; value: LoadingScreenDuration }> = [
  { label: "1 hour", value: "1h" },
  { label: "1 day", value: "1d" },
  { label: "7 days", value: "7d" },
  { label: "30 days", value: "30d" },
  { label: "Permanent", value: "permanent" },
  { label: "Custom", value: "custom" },
];

function expiryLabel(s: LoadingScreen): string {
  if (!s.expiresAt) return "Permanent";
  const remaining = s.remainingMs ?? Date.parse(s.expiresAt) - Date.now();
  if (s.expired || remaining <= 0) return "Expired";
  const minutes = Math.round(remaining / 60000);
  if (minutes < 60) return `Expires in ${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `Expires in ${hours}h`;
  const days = Math.round(hours / 24);
  if (days < 60) return `Expires in ${days} days`;
  return `Expires in ${Math.round(days / 30)} months`;
}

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

      <div className="fluxrec-admin-head" style={{ marginTop: 34 }}>
        <span className="fluxrec-admin-icon"><ImagePlus className="h-6 w-6" /></span>
        <div>
          <h2>Loading screens</h2>
          <p>Publish promo screens shown while players switch rooms. Publish as many as you want — active screens rotate in-game.</p>
        </div>
      </div>
      <LoadingScreensManager />

      <div className="fluxrec-admin-head" style={{ marginTop: 34 }}>
        <span className="fluxrec-admin-icon"><Megaphone className="h-6 w-6" /></span>
        <div>
          <h2>Announcements</h2>
          <p>Official announcements for every player — they land in the watch notifications Official tab, live for online players.</p>
        </div>
      </div>
      <AnnouncementsManager />

      <div className="fluxrec-admin-head" style={{ marginTop: 34 }}>
        <span className="fluxrec-admin-icon"><Ban className="h-6 w-6" /></span>
        <div>
          <h2>Ban appeals</h2>
          <p>Appeals submitted at flux.sitey.my/appeal. Search the player above and hit Lift ban to approve — it takes effect in-game immediately.</p>
        </div>
      </div>
      <BanAppealsList />
    </section>
  );
}


function LoadingScreensManager() {
  const [screens, setScreens] = useState<LoadingScreen[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [duration, setDuration] = useState<LoadingScreenDuration>("permanent");
  const [customMonths, setCustomMonths] = useState("1");
  const [customDays, setCustomDays] = useState("0");
  const [working, setWorking] = useState(false);

  const load = async () => {
    try {
      const data = await listLoadingScreens();
      setScreens(data.screens ?? []);
    } catch {
      /* panel still usable for publishing */
    }
  };
  useEffect(() => { void load(); }, []);

  const pick = (file: File | null) => {
    setImage(file);
    setPreview(file ? URL.createObjectURL(file) : null);
  };

  const publish = async () => {
    if (!title.trim() || !image) return;
    setWorking(true);
    try {
      await publishLoadingScreen(title.trim(), description.trim(), image, duration, {
        months: Number(customMonths) || 0,
        days: Number(customDays) || 0,
      });
      toast.success("Loading screen published — it will rotate in-game");
      setTitle(""); setDescription(""); pick(null);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Publish failed");
    } finally {
      setWorking(false);
    }
  };

  return (
    <div>
      <div className="fluxrec-admin-grid">
        <article>
          <h3><ImagePlus className="h-5 w-5" /> New loading screen</h3>
          <p>Title and short description appear over the image while rooms load.</p>
          <div style={{ display: "grid", gap: 10 }}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" maxLength={120} className="h-11 rounded-2xl" />
            <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Short description" maxLength={240} className="h-11 rounded-2xl" />
            <Input type="file" accept="image/png,image/jpeg" className="h-11 rounded-2xl"
              onChange={(e) => pick(e.target.files?.[0] ?? null)} />
            <p style={{ margin: 0 }}>How long should this screen stay up?</p>
            <div className="fluxrec-admin-durations" style={{ margin: 0 }}>
              {SCREEN_DURATIONS.map((d) => (
                <button key={d.value} type="button"
                  className={duration === d.value ? "is-selected" : ""}
                  style={duration === d.value ? { background: "#1d9bf0", borderColor: "#1d9bf0", color: "#fff" } : undefined}
                  onClick={() => setDuration(d.value)}>{d.label}</button>
              ))}
            </div>
            {duration === "custom" ? (
              <div className="fluxrec-admin-row">
                <label style={{ flex: 1, fontSize: 13, fontWeight: 700 }}>
                  Months
                  <Input type="number" min={0} max={120} value={customMonths}
                    onChange={(e) => setCustomMonths(e.target.value)} className="h-11 rounded-full" />
                </label>
                <label style={{ flex: 1, fontSize: 13, fontWeight: 700 }}>
                  Days
                  <Input type="number" min={0} max={3650} value={customDays}
                    onChange={(e) => setCustomDays(e.target.value)} className="h-11 rounded-full" />
                </label>
              </div>
            ) : null}
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Loading screen preview" style={{ width: "100%", borderRadius: 16 }} />
            ) : null}
            <Button disabled={working || !title.trim() || !image || (duration === "custom" && (Number(customMonths) || 0) + (Number(customDays) || 0) === 0)} className="rounded-full font-black" onClick={() => void publish()}>
              {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
              Publish loading screen
            </Button>
          </div>
        </article>
        {screens.map((s) => (
          <article key={s.id}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={s.imageUrl} alt={s.title} style={{ width: "100%", borderRadius: 16, marginBottom: 12 }} />
            <h3>{s.title}</h3>
            <p>{s.description || "—"} · {s.active ? "Active (rotating)" : "Paused"} · {expiryLabel(s)}</p>
            <div className="fluxrec-admin-row">
              <Button variant="outline" className="rounded-full" disabled={working}
                onClick={() => void toggleLoadingScreen(s.id, !s.active).then(load)}>
                {s.active ? "Pause" : "Activate"}
              </Button>
              <Button variant="destructive" className="rounded-full" disabled={working}
                onClick={() => {
                  if (window.confirm(`Delete loading screen "${s.title}"?`))
                    void deleteLoadingScreen(s.id).then(load);
                }}>
                <Trash2 className="h-4 w-4" /> Delete
              </Button>
            </div>
          </article>
        ))}
      </div>
      {screens.length === 0 ? (
        <p className="fluxrec-admin-empty">No loading screens published yet.</p>
      ) : null}
    </div>
  );
}


function BanAppealsList() {
  const [appeals, setAppeals] = useState<BanAppeal[]>([]);
  useEffect(() => {
    listBanAppeals()
      .then((d) => setAppeals(d.appeals ?? []))
      .catch(() => undefined);
  }, []);
  if (!appeals.length) return <p className="fluxrec-admin-empty">No ban appeals yet.</p>;
  return (
    <div className="fluxrec-admin-results">
      {appeals.map((a) => (
        <div key={a.id} style={{ padding: "14px 18px", borderRadius: 18, border: "1px solid rgba(127,127,127,.25)" }}>
          <strong>@{a.username}</strong> <span>{a.code ?? ""} · {new Date(a.created_at).toLocaleString()}</span>
          <p style={{ margin: "6px 0 0" }}>{a.message}</p>
        </div>
      ))}
    </div>
  );
}


function AnnouncementsManager() {
  const [items, setItems] = useState<OfficialAnnouncement[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const load = async () => {
    try {
      const data = await listAnnouncements();
      setItems(data.announcements ?? []);
    } catch {
      /* panel still usable for publishing */
    }
  };
  useEffect(() => { void load(); }, []);

  const pick = (file: File | null) => {
    setImage(file);
    setPreview(file ? URL.createObjectURL(file) : null);
  };

  const publish = async () => {
    if (!title.trim() || !body.trim()) return;
    setWorking(true);
    try {
      await publishAnnouncement(title.trim(), body.trim(), image);
      toast.success("Announcement sent to all players' Official tab");
      setTitle(""); setBody(""); pick(null);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Publish failed");
    } finally {
      setWorking(false);
    }
  };

  return (
    <div>
      <div className="fluxrec-admin-grid">
        <article>
          <h3><Megaphone className="h-5 w-5" /> New announcement</h3>
          <p>Title, description and an optional image — same as loading screens.</p>
          <div style={{ display: "grid", gap: 10 }}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" maxLength={120} className="h-11 rounded-2xl" />
            <Input value={body} onChange={(e) => setBody(e.target.value)} placeholder="Description" maxLength={4000} className="h-11 rounded-2xl" />
            <Input type="file" accept="image/png,image/jpeg" className="h-11 rounded-2xl"
              onChange={(e) => pick(e.target.files?.[0] ?? null)} />
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Announcement preview" style={{ width: "100%", borderRadius: 16 }} />
            ) : null}
            <Button disabled={working || !title.trim() || !body.trim()} className="rounded-full font-black" onClick={() => void publish()}>
              {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <Megaphone className="h-4 w-4" />}
              Send to all players
            </Button>
          </div>
        </article>
        {items.map((a) => (
          <article key={a.announcementId}>
            {a.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={a.imageUrl} alt={a.title} style={{ width: "100%", borderRadius: 16, marginBottom: 12 }} />
            ) : null}
            <h3>{a.title}</h3>
            <p>{a.body} · {new Date(a.createdAt).toLocaleString()}</p>
            <div className="fluxrec-admin-row">
              <Button variant="destructive" className="rounded-full" disabled={working}
                onClick={() => {
                  if (window.confirm(`Delete announcement "${a.title}"?`))
                    void deleteAnnouncement(a.announcementId).then(load);
                }}>
                <Trash2 className="h-4 w-4" /> Delete
              </Button>
            </div>
          </article>
        ))}
      </div>
      {items.length === 0 ? (
        <p className="fluxrec-admin-empty">No announcements published yet.</p>
      ) : null}
    </div>
  );
}
