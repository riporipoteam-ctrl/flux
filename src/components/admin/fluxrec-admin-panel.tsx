"use client";

import { useEffect, useState } from "react";
import { Ban, Coins, Crown, Eye, Gamepad2, Ghost, Gift, ImagePlus, Loader2, LogOut, Megaphone, Percent, Rocket, Search, Star, Trash2, UserCheck, VolumeX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  banGamePlayer,
  giftEveryone,
  grantGameTokens,
  listGiftEveryoneHistory,
  type GiftEveryoneBatch,
  type GiftEveryoneResult,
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
  setPlayerRank,
  getPlayerLevel,
  setPlayerLevel,
  listLevelSetHistory,
  type LevelSetAuditEntry,
  type PlayerLevel,
  listBanProposals,
  reviewBanProposal,
  type BanProposal,
  trollAction,
  spectatePlayer,
  getStoreDiscount,
  previewStoreDiscount,
  setStoreDiscount,
  clearStoreDiscount,
  type StoreDiscount,
  type StoreDiscountAuditEntry,
  type StoreDiscountInput,
  type StoreDiscountPreview,
  type StoreDiscountScope,
  type SpectatePreview,
  type TrollAction,
} from "@/services/fluxrec-admin";
import { GameAvatar } from "@/components/admin/game-avatar";
import { gameImageFallbackUrl } from "@/services/fluxrec-pairing";

/** Retry a game image through the CMO backup /img route once. */
function retryViaCmo(e: { currentTarget: HTMLImageElement }, url?: string | null) {
  const fb = gameImageFallbackUrl(url);
  if (fb && e.currentTarget.src !== fb) e.currentTarget.src = fb;
}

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

/** YYYY-MM-DD for a date input, `days` from today (local). */
function plusDateInputValue(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const PLUS_DATE_PRESETS: Array<{ label: string; days: number }> = [
  { label: "7 days", days: 7 },
  { label: "30 days", days: 30 },
  { label: "90 days", days: 90 },
  { label: "1 year", days: 365 },
];

/** "Flux Rec+ until 31 Jan 2027" / "forever" / "no Plus" for a player row. */
function plusStatusLabel(player: GamePlayer): string {
  if (!player.hasPlus) return "No Flux Rec+ right now.";
  if (!player.plusUntil || player.plusUntil >= "9999-01-01") return "Flux Rec+ forever.";
  return `Flux Rec+ until ${new Date(player.plusUntil).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  })}.`;
}


/**
 * Gift everyone: tokens or Flux Rec+ for every account. Two-step on purpose —
 * Preview (dry run, writes nothing, shows the real account count) first, then
 * type GIFT EVERYONE to unlock the real button. Each real run carries a fresh
 * idempotency key, so a double tap/retry returns the same batch instead of
 * granting twice. Changing the amount/duration clears the preview + confirm.
 */
function GiftEveryoneManager() {
  const [kind, setKind] = useState<"tokens" | "plus">("tokens");
  const [amount, setAmount] = useState("1000");
  const [plusValue, setPlusValue] = useState("1");
  const [plusUnit, setPlusUnit] = useState<"months" | "days" | "date">("months");
  const [plusExpiryDate, setPlusExpiryDate] = useState(() => plusDateInputValue(30));
  const [preview, setPreview] = useState<GiftEveryoneResult | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [lastResult, setLastResult] = useState<GiftEveryoneResult | null>(null);
  const [history, setHistory] = useState<GiftEveryoneBatch[]>([]);
  const [working, setWorking] = useState<string | null>(null);

  const loadHistory = async () => {
    try {
      const data = await listGiftEveryoneHistory();
      setHistory(data.batches ?? []);
    } catch {
      // History is informational; the gift controls must still render.
    }
  };
  useEffect(() => { void loadHistory(); }, []);

  const resetGate = () => { setPreview(null); setConfirmText(""); };
  const sizeInput = () =>
    kind === "tokens"
      ? { amount: Number(amount) || 0 }
      : plusUnit === "months"
        ? { durationMonths: Number(plusValue) || 0 }
        : plusUnit === "days"
          ? { durationDays: Number(plusValue) || 0 }
          : { expiryDate: plusExpiryDate };
  const sizeLabel = () =>
    kind === "tokens"
      ? `${Number(amount).toLocaleString()} tokens`
      : plusUnit === "months"
        ? Number(plusValue) === 0
          ? "Flux Rec+ forever"
          : `${plusValue} month${Number(plusValue) === 1 ? "" : "s"} of Flux Rec+`
        : plusUnit === "days"
          ? `${plusValue} day${Number(plusValue) === 1 ? "" : "s"} of Flux Rec+`
          : `Flux Rec+ until ${plusExpiryDate}`;

  const runPreview = async () => {
    setWorking("gift-preview");
    try {
      const data = await giftEveryone({ kind, ...sizeInput(), dryRun: true });
      setPreview(data);
      setLastResult(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Preview failed");
    } finally {
      setWorking(null);
    }
  };

  const runGift = async () => {
    if (!preview || confirmText !== "GIFT EVERYONE") return;
    if (!window.confirm(`Gift ${sizeLabel()} to all ${preview.accounts.toLocaleString()} accounts? This cannot be undone.`)) return;
    setWorking("gift-apply");
    try {
      const key = `gift-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      const data = await giftEveryone({
        kind,
        ...sizeInput(),
        dryRun: false,
        confirm: confirmText,
        idempotencyKey: key,
      });
      setLastResult(data);
      resetGate();
      toast.success(
        data.duplicate
          ? "That gift batch was already applied — nobody was gifted twice."
          : `Gifted ${sizeLabel()} to ${data.accounts.toLocaleString()} accounts.`
      );
      await loadHistory();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gift failed — nothing was applied. Preview again and retry.");
    } finally {
      setWorking(null);
    }
  };

  return (
    <>
      <div className="fluxrec-admin-head" style={{ marginTop: 34 }}>
        <span className="fluxrec-admin-icon"><Gift className="h-6 w-6" /></span>
        <div>
          <h2>Gift everyone</h2>
          <p>Give every Flux Rec account tokens or Flux Rec+ in one batch. Preview first — it counts the real accounts and writes nothing. Plus extends active members, never shortens them, and appears in-game instantly for online players.</p>
        </div>
      </div>
      <div className="fluxrec-admin-grid">
        <article>
          <h3><Gift className="h-5 w-5" /> Tokens or Flux Rec+ for everyone</h3>
          <div className="fluxrec-admin-durations" role="group" aria-label="Gift kind">
            <button type="button" className={kind === "tokens" ? "is-selected" : ""} onClick={() => { setKind("tokens"); resetGate(); }}>
              <Coins className="h-4 w-4" /> Tokens
            </button>
            <button type="button" className={kind === "plus" ? "is-selected" : ""} onClick={() => { setKind("plus"); resetGate(); }}>
              <Crown className="h-4 w-4" /> Flux Rec+
            </button>
          </div>
          {kind === "tokens" ? (
            <>
              <p>Tokens per account (every account, online or not).</p>
              <div className="fluxrec-admin-row">
                <Input type="number" min={1} value={amount} onChange={(e) => { setAmount(e.target.value); resetGate(); }} className="h-11 rounded-full" aria-label="Tokens per account" />
              </div>
            </>
          ) : (
            <>
              <p>Plus per account. Months are 30 days each; 0 months = forever — or pick the exact date it expires.</p>
              <div className="fluxrec-admin-row">
                {plusUnit === "date" ? (
                  <Input type="date" value={plusExpiryDate} min={plusDateInputValue(1)} onChange={(e) => { setPlusExpiryDate(e.target.value); resetGate(); }} className="h-11 rounded-full" aria-label="Plus expiry date" />
                ) : (
                  <Input type="number" min={0} value={plusValue} onChange={(e) => { setPlusValue(e.target.value); resetGate(); }} className="h-11 rounded-full" aria-label="Plus duration" />
                )}
                <div className="fluxrec-admin-durations" style={{ margin: 0 }} role="group" aria-label="Plus duration unit">
                  <button type="button" className={plusUnit === "months" ? "is-selected" : ""} onClick={() => { setPlusUnit("months"); resetGate(); }}>Months</button>
                  <button type="button" className={plusUnit === "days" ? "is-selected" : ""} onClick={() => { setPlusUnit("days"); resetGate(); }}>Days</button>
                  <button type="button" className={plusUnit === "date" ? "is-selected" : ""} onClick={() => { setPlusUnit("date"); resetGate(); }}>Expiry date</button>
                </div>
              </div>
              {plusUnit === "date" ? (
                <div className="fluxrec-admin-durations" role="group" aria-label="Plus expiry presets">
                  {PLUS_DATE_PRESETS.map((preset) => (
                    <button key={preset.label} type="button" onClick={() => { setPlusExpiryDate(plusDateInputValue(preset.days)); resetGate(); }}>{preset.label}</button>
                  ))}
                </div>
              ) : null}
            </>
          )}
          <div className="fluxrec-admin-row" style={{ marginTop: 14 }}>
            <Button variant="outline" disabled={working !== null} className="rounded-full font-black" onClick={() => void runPreview()}>
              {working === "gift-preview" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
              Preview — count accounts
            </Button>
          </div>
          {preview ? (
            <div style={{ marginTop: 16 }}>
              <p style={{ marginBottom: 10 }}>
                <strong>{preview.accounts.toLocaleString()} accounts</strong> would each get {sizeLabel()}
                {preview.totalTokens !== null ? <> — <strong>{preview.totalTokens.toLocaleString()} tokens</strong> total</> : null}
                {preview.alreadyPlus !== null ? <> · {preview.alreadyPlus.toLocaleString()} already have active Plus (they get extended)</> : null}
                . Nothing has been sent yet.
              </p>
              <p style={{ marginBottom: 10 }}>Type <strong>GIFT EVERYONE</strong> to unlock the real gift:</p>
              <div className="fluxrec-admin-row">
                <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="GIFT EVERYONE" className="h-11 rounded-full" aria-label="Type GIFT EVERYONE to confirm" autoCapitalize="characters" autoCorrect="off" />
                <Button disabled={working !== null || confirmText !== "GIFT EVERYONE"} className="rounded-full font-black" onClick={() => void runGift()}>
                  {working === "gift-apply" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gift className="h-4 w-4" />}
                  Gift everyone now
                </Button>
              </div>
            </div>
          ) : null}
          {lastResult ? (
            <p style={{ marginTop: 16 }}>
              Done: {lastResult.kind === "tokens"
                ? `${(lastResult.amount ?? 0).toLocaleString()} tokens`
                : lastResult.expiresAt
                  ? `Flux Rec+ until ${lastResult.expiresAt.slice(0, 10)}`
                  : lastResult.durationDays === 0
                    ? "Flux Rec+ forever"
                    : `${lastResult.durationDays} days of Flux Rec+`} gifted to {lastResult.accounts.toLocaleString()} accounts
              {lastResult.duplicate ? " (already-applied batch — no double gift)" : ""}. {lastResult.note}
            </p>
          ) : null}
          {history.length ? (
            <div style={{ marginTop: 16 }}>
              <p style={{ marginBottom: 8 }}><strong>Recent gift batches</strong></p>
              {history.slice(0, 5).map((b) => (
                <p key={b.idempotencyKey} style={{ marginBottom: 4 }}>
                  {new Date(b.createdAt).toLocaleString()} · {b.kind === "tokens"
                    ? `${(b.amount ?? 0).toLocaleString()} tokens`
                    : b.durationDays === 0
                      ? "Plus forever"
                      : `${b.durationDays} days Plus`} · {b.accounts.toLocaleString()} accounts · by {b.actor}
                </p>
              ))}
            </div>
          ) : null}
        </article>
      </div>
    </>
  );
}

export default function FluxRecAdminPanel() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GamePlayer[]>([]);
  const [selected, setSelected] = useState<GamePlayer | null>(null);
  const [tokens, setTokens] = useState("1000");
  const [boosts, setBoosts] = useState("3");
  const [months, setMonths] = useState("1");
  const [plusMode, setPlusMode] = useState<"date" | "months" | "days">("date");
  const [plusExpiryDate, setPlusExpiryDate] = useState(() => plusDateInputValue(30));
  const [level, setLevel] = useState("50");
  const [currentLevel, setCurrentLevel] = useState<PlayerLevel | null>(null);
  const [levelHistory, setLevelHistory] = useState<LevelSetAuditEntry[]>([]);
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

  // Levels: show the selected player's real stored level before changing it,
  // plus the recent audited level sets.
  useEffect(() => {
    setCurrentLevel(null);
    if (!selected) return;
    let cancelled = false;
    getPlayerLevel(selected.username)
      .then((data) => { if (!cancelled) setCurrentLevel(data); })
      .catch(() => { if (!cancelled) setCurrentLevel(null); });
    listLevelSetHistory()
      .then((data) => { if (!cancelled) setLevelHistory(data.sets ?? []); })
      .catch(() => { if (!cancelled) setLevelHistory([]); });
    return () => { cancelled = true; };
  }, [selected]);

  const applyLevel = async () => {
    const target = Number(level);
    if (!Number.isInteger(target) || target < 1 || target > 50) {
      toast.error("Level must be a whole number from 1 to 50");
      return;
    }
    setWorking("level");
    try {
      const data = await setPlayerLevel(name, target);
      setCurrentLevel({
        success: true,
        username: data.username,
        accountId: data.accountId,
        level: data.level,
        xp: data.xp,
        maxLevel: 50,
      });
      toast.success(`@${name} is now level ${data.level} (was ${data.previousLevel})`);
      listLevelSetHistory()
        .then((h) => setLevelHistory(h.sets ?? []))
        .catch(() => undefined);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Admin action failed");
    } finally {
      setWorking(null);
    }
  };

  return (
    <section className="fluxrec-admin">
      <div className="fluxrec-admin-head">
        <span className="fluxrec-admin-icon"><Gamepad2 className="h-6 w-6" /></span>
        <div>
          <h2>Flux Rec game admin</h2>
          <p>Grant tokens, room boosts and Flux Rec+ — or ban a player. Bans kick them to their dorm and show the ban message in-game with your reason and duration.</p>
        </div>
      </div>

      <GiftEveryoneManager />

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
              <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <GameAvatar profileImage={p.profileImage} name={p.displayName || p.username} size={40} />
                <span>
                  <strong>{p.displayName || p.username}</strong>
                  <span style={{ display: "block" }}>@{p.username} · #{p.accountId}{p.isDeveloper ? " · developer" : ""}{p.isModerator ? " · moderator" : ""}</span>
                </span>
              </span>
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
            <p>{plusStatusLabel(selected)} Pick the exact date it expires, or a duration (extends, never shortens). Applies in-game instantly.</p>
            <div className="fluxrec-admin-durations" role="group" aria-label="Plus expiry mode">
              <button type="button" className={plusMode === "date" ? "is-selected" : ""} onClick={() => setPlusMode("date")}>Expiry date</button>
              <button type="button" className={plusMode === "months" ? "is-selected" : ""} onClick={() => setPlusMode("months")}>Months</button>
              <button type="button" className={plusMode === "days" ? "is-selected" : ""} onClick={() => setPlusMode("days")}>Days</button>
            </div>
            {plusMode === "date" ? (
              <div className="fluxrec-admin-durations" role="group" aria-label="Plus expiry presets">
                {PLUS_DATE_PRESETS.map((preset) => (
                  <button key={preset.label} type="button" onClick={() => setPlusExpiryDate(plusDateInputValue(preset.days))}>{preset.label}</button>
                ))}
              </div>
            ) : null}
            <div className="fluxrec-admin-row">
              {plusMode === "date" ? (
                <Input type="date" value={plusExpiryDate} min={plusDateInputValue(1)} onChange={(e) => setPlusExpiryDate(e.target.value)} className="h-11 rounded-full" aria-label="Plus expiry date" />
              ) : (
                <Input type="number" min={0} value={months} onChange={(e) => setMonths(e.target.value)} className="h-11 rounded-full" aria-label={plusMode === "months" ? "Plus months (0 = forever)" : "Plus days"} />
              )}
              <Button disabled={working !== null || (plusMode === "date" && !plusExpiryDate)} className="rounded-full font-black"
                onClick={() => void run("plus", async () => {
                  const result = await setGamePlus(
                    name,
                    plusMode === "date"
                      ? { expiryDate: plusExpiryDate }
                      : plusMode === "days"
                        ? { durationDays: Number(months) || 0 }
                        : { durationMonths: Number(months) || 0 }
                  );
                  setSelected((prev) => prev ? { ...prev, hasPlus: result.hasPlus, plusSince: result.plusSince, plusUntil: result.plusUntil } : prev);
                }, `Flux Rec+ updated for @${name} — live in-game now`)}>
                Set Plus
              </Button>
              <Button variant="outline" disabled={working !== null} className="rounded-full"
                onClick={() => void run("plus", async () => {
                  const result = await setGamePlus(name, { remove: true });
                  setSelected((prev) => prev ? { ...prev, hasPlus: result.hasPlus, plusSince: result.plusSince, plusUntil: result.plusUntil } : prev);
                }, `Flux Rec+ removed for @${name}`)}>
                Remove
              </Button>
            </div>
            {plusMode === "months" ? <p>0 months = forever.</p> : null}
          </article>

          <article>
            <h3><Star className="h-5 w-5" /> Levels</h3>
            <p>
              Set @{name}&apos;s level, 1–50.
              {currentLevel
                ? ` Currently level ${currentLevel.level} (${currentLevel.xp} XP into it).`
                : " Loading current level…"}
              {" "}XP resets to the start of the new level and their in-game
              level bar updates live. Every change is recorded.
            </p>
            <div className="fluxrec-admin-row">
              <Input
                type="number"
                min={1}
                max={50}
                step={1}
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="h-11 rounded-full"
                aria-label="Level, 1 to 50"
              />
              <Button disabled={working !== null} className="rounded-full font-black"
                onClick={() => void applyLevel()}>
                {working === "level" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Star className="h-4 w-4" />}
                Set level
              </Button>
            </div>
            <div className="fluxrec-admin-row">
              {[1, 10, 25, 50].map((preset) => (
                <Button key={preset} variant="outline" disabled={working !== null}
                  className="rounded-full" onClick={() => setLevel(String(preset))}>
                  Level {preset}
                </Button>
              ))}
            </div>
            {levelHistory.length ? (
              <p>
                Recent level changes:{" "}
                {levelHistory.slice(0, 5).map((h) =>
                  `@${h.username} ${h.previousLevel} → ${h.level}`
                ).join(" · ")}
              </p>
            ) : null}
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
            <div className="fluxrec-admin-row">
              <Button variant="outline" disabled={working !== null} className="rounded-full"
                onClick={() => void run("rank", () => setPlayerRank(name, "volunteer_mod"), `@${name} is now volunteer moderator`)}>
                Rank: Volunteer Moderator
              </Button>
              <Button variant="outline" disabled={working !== null} className="rounded-full"
                onClick={() => void run("rank", () => setPlayerRank(name, "none"), `@${name} rank removed`)}>
                Remove rank
              </Button>
            </div>
          </article>
        </div>
      ) : (
        <p className="fluxrec-admin-empty">Search a player to grant tokens, boosts, Plus — or ban them.</p>
      )}

      <div className="fluxrec-admin-head" style={{ marginTop: 34 }}>
        <span className="fluxrec-admin-icon"><Ghost className="h-6 w-6" /></span>
        <div>
          <h2>Troll page</h2>
          <p>Owner-only chaos for the selected player (search yourself to troll yourself). Jumpscare, warn, kick to dorm, mute, logout, gift bomb — plus a spectate preview. Fly / Maker Pen / takeover are client-side with no server lever; dev rank is the real unlock for those tools.</p>
        </div>
      </div>
      <TrollManager selected={selected} run={run} working={working} />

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
        <span className="fluxrec-admin-icon"><Percent className="h-6 w-6" /></span>
        <div>
          <h2>Store discounts</h2>
          <p>Percent off in the game store — everything, one category, or specific items. Prices change in the store itself (browse and buy agree), with the sale pip shown in-game. Clear it to end the sale.</p>
        </div>
      </div>
      <StoreDiscountManager />


      <div className="fluxrec-admin-head" style={{ marginTop: 34 }}>
        <span className="fluxrec-admin-icon"><Ban className="h-6 w-6" /></span>
        <div>
          <h2>Ban appeals</h2>
          <p>Appeals submitted at flux.sitey.my/appeal. Search the player above and hit Lift ban to approve — it takes effect in-game immediately.</p>
        </div>
      </div>
      <BanAppealsList />
      <div className="fluxrec-admin-head" style={{ marginTop: 34 }}>
        <span className="fluxrec-admin-icon"><Ban className="h-6 w-6" /></span>
        <div>
          <h2>Volunteer mod ban proposals</h2>
          <p>Mods cannot ban directly. Confirm to apply the ban, decline to drop it.</p>
        </div>
      </div>
      <BanProposalsList />
    </section>
  );
}


const DISCOUNT_CATEGORIES: Array<{ value: string; label: string }> = [
  { value: "avatar", label: "Avatar items (clothing)" },
  { value: "consumable", label: "Consumables (food, potions, boosts)" },
  { value: "equipment", label: "Equipment / skins" },
  { value: "rarity-0", label: "Rarity: Common" },
  { value: "rarity-10", label: "Rarity: Uncommon" },
  { value: "rarity-20", label: "Rarity: Rare" },
  { value: "rarity-30", label: "Rarity: Epic" },
  { value: "rarity-50", label: "Rarity: Legendary" },
];

function discountSummary(d: StoreDiscount): string {
  const scope =
    d.scope === "all"
      ? "all items"
      : d.scope === "category"
        ? (DISCOUNT_CATEGORIES.find((c) => c.value === d.category)?.label ?? d.category ?? "category")
        : `${d.itemIds.length} item${d.itemIds.length === 1 ? "" : "s"} (${d.itemIds.slice(0, 8).join(", ")}${d.itemIds.length > 8 ? "…" : ""})`;
  const window = [
    d.startsAt ? `from ${new Date(d.startsAt).toLocaleString()}` : null,
    d.endsAt ? `until ${new Date(d.endsAt).toLocaleString()}` : null,
  ].filter(Boolean).join(" ");
  return `${d.percent}% off ${scope}${window ? ` — ${window}` : ""}`;
}

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function StoreDiscountManager() {
  const [current, setCurrent] = useState<StoreDiscount | null>(null);
  const [active, setActive] = useState(false);
  const [audit, setAudit] = useState<StoreDiscountAuditEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [percent, setPercent] = useState("25");
  const [scope, setScope] = useState<StoreDiscountScope>("all");
  const [category, setCategory] = useState("avatar");
  const [itemIdsText, setItemIdsText] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [preview, setPreview] = useState<StoreDiscountPreview | null>(null);
  const [working, setWorking] = useState<string | null>(null);

  const load = async () => {
    try {
      const data = await getStoreDiscount();
      setCurrent(data.discount);
      setActive(data.active);
      setAudit(data.audit ?? []);
      if (data.discount) {
        setPercent(String(data.discount.percent));
        setScope(data.discount.scope);
        if (data.discount.category) setCategory(data.discount.category);
        setItemIdsText(data.discount.itemIds.join(", "));
        setStartsAt(toLocalInput(data.discount.startsAt));
        setEndsAt(toLocalInput(data.discount.endsAt));
      }
    } catch {
      // Panel still renders; actions surface their own errors.
    } finally {
      setLoaded(true);
    }
  };

  useEffect(() => { void load(); }, []);

  const buildInput = (): StoreDiscountInput | null => {
    const pct = Number(percent);
    if (!Number.isInteger(pct) || pct < 0 || pct > 90) {
      toast.error("Percent must be a whole number between 0 and 90");
      return null;
    }
    const itemIds = itemIdsText.split(/[\s,]+/).filter(Boolean).map(Number);
    if (scope === "items" && (!itemIds.length || itemIds.some((id) => !Number.isInteger(id) || id <= 0))) {
      toast.error("Enter item IDs as numbers separated by commas, e.g. 2208, 32322");
      return null;
    }
    return {
      percent: pct,
      scope,
      ...(scope === "category" ? { category } : {}),
      ...(scope === "items" ? { itemIds } : {}),
      startsAt: startsAt ? new Date(startsAt).toISOString() : null,
      endsAt: endsAt ? new Date(endsAt).toISOString() : null,
    };
  };

  const runPreview = async () => {
    const input = buildInput();
    if (!input) return;
    setWorking("preview");
    try {
      setPreview(await previewStoreDiscount(input));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Preview failed");
    } finally {
      setWorking(null);
    }
  };

  const apply = async () => {
    const input = buildInput();
    if (!input) return;
    if (!window.confirm(`Apply ${input.percent}% off (${input.scope}) to the game store? Prices change for every player.`)) return;
    setWorking("set");
    try {
      const data = await setStoreDiscount(input);
      setPreview(data);
      toast.success(
        data.affectedCount !== null
          ? `Discount live — ${data.affectedCount} main-store items affected`
          : "Discount saved"
      );
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not set discount");
    } finally {
      setWorking(null);
    }
  };

  const clear = async () => {
    if (!window.confirm("Clear the store discount? Prices go back to normal for every player.")) return;
    setWorking("clear");
    try {
      await clearStoreDiscount();
      setPreview(null);
      toast.success("Store discount cleared");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not clear discount");
    } finally {
      setWorking(null);
    }
  };

  return (
    <div className="fluxrec-admin-grid">
      <article>
        <h3><Percent className="h-5 w-5" /> Current discount</h3>
        <p>
          {!loaded
            ? "Loading…"
            : current
              ? `${discountSummary(current)} — ${active ? "LIVE now" : "not live (outside its window or 0%)"}, set by ${current.updatedBy}.`
              : "No discount set. Store prices are normal."}
        </p>
        <div className="fluxrec-admin-row">
          <Input type="number" min={0} max={90} value={percent} onChange={(e) => setPercent(e.target.value)} className="h-11 rounded-full" aria-label="Percent off" />
          <span style={{ alignSelf: "center", fontWeight: 800 }}>% off</span>
        </div>
        <div className="fluxrec-admin-durations">
          {([["all", "All items"], ["category", "One category"], ["items", "Specific items"]] as Array<[StoreDiscountScope, string]>).map(([value, label]) => (
            <button key={value} type="button" className={scope === value ? "is-selected" : ""} onClick={() => setScope(value)}>{label}</button>
          ))}
        </div>
        {scope === "category" ? (
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="h-11 rounded-full" style={{ width: "100%", padding: "0 14px" }} aria-label="Category">
            {DISCOUNT_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        ) : null}
        {scope === "items" ? (
          <Input value={itemIdsText} onChange={(e) => setItemIdsText(e.target.value)} placeholder="Item IDs, e.g. 2208, 32322, 32323" className="h-11 rounded-2xl" />
        ) : null}
        <label style={{ display: "block", fontSize: 13, fontWeight: 700 }}>
          Starts (optional)
          <Input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className="h-11 rounded-2xl" />
        </label>
        <label style={{ display: "block", fontSize: 13, fontWeight: 700 }}>
          Ends (optional)
          <Input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className="h-11 rounded-2xl" />
        </label>
        {preview ? (
          <p>
            {preview.affectedCount !== null
              ? `Preview: ${preview.affectedCount} of ${preview.totalItems} main-store items affected.`
              : "Preview count unavailable right now (store catalog unreachable)."}
            {preview.examples.length
              ? ` Examples: ${preview.examples.map((e) => `${e.name || `#${e.id}`}${e.currentPrice !== null ? ` (${e.currentPrice} tokens now)` : ""}`).join(", ")}.`
              : ""}
          </p>
        ) : null}
        <div className="fluxrec-admin-row">
          <Button variant="outline" disabled={working !== null} className="rounded-full" onClick={() => void runPreview()}>
            {working === "preview" ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Preview
          </Button>
          <Button disabled={working !== null} className="rounded-full font-black" onClick={() => void apply()}>
            {working === "set" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Percent className="h-4 w-4" />} Apply discount
          </Button>
          <Button variant="outline" disabled={working !== null || !current} className="rounded-full" onClick={() => void clear()}>
            Clear discount
          </Button>
        </div>
        {audit.length ? (
          <div>
            <p style={{ fontWeight: 800 }}>Recent changes</p>
            {audit.slice(0, 5).map((entry) => (
              <p key={entry.id} style={{ fontSize: 13 }}>
                {new Date(entry.createdAt).toLocaleString()} — {entry.actor}{" "}
                {entry.action === "clear"
                  ? "cleared the discount"
                  : `set ${entry.percent}% off ${entry.scope}${entry.category ? ` (${entry.category})` : ""}${entry.scope === "items" ? ` (${entry.itemIds.length} items)` : ""}`}
              </p>
            ))}
          </div>
        ) : null}
      </article>
    </div>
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
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load loading screens");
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
      const published = (await publishLoadingScreen(title.trim(), description.trim(), image, duration, {
        months: Number(customMonths) || 0,
        days: Number(customDays) || 0,
      })) as { screen?: LoadingScreen };
      if (published.screen) {
        const scr = published.screen;
        setScreens((prev) => [{ ...scr, imageUrl: scr.imageUrl || `https://img.ripo-ripoteam.workers.dev/${scr.imageName}`, expired: false, remainingMs: scr.expiresAt ? Math.max(0, Date.parse(scr.expiresAt) - Date.now()) : null }, ...prev.filter((x) => x.id !== scr.id)]);
      }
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
            <img src={s.imageUrl} alt={s.title} onError={(e) => retryViaCmo(e, s.imageUrl)} style={{ width: "100%", borderRadius: 16, marginBottom: 12 }} />
            <h3>{s.title}</h3>
            <p>{s.description || "—"} · {s.active ? "Active (rotating)" : "Paused"} · {expiryLabel(s)}</p>
            <div className="fluxrec-admin-row">
              <Button variant="outline" className="rounded-full" disabled={working}
                onClick={() => {
                  setWorking(true);
                  void toggleLoadingScreen(s.id, !s.active)
                    .then(async () => { toast.success(s.active ? "Loading screen paused" : "Loading screen activated"); await load(); })
                    .catch((e) => toast.error(e instanceof Error ? e.message : "Toggle failed"))
                    .finally(() => setWorking(false));
                }}>
                {s.active ? "Pause" : "Activate"}
              </Button>
              <Button variant="destructive" className="rounded-full" disabled={working}
                onClick={() => {
                  if (!window.confirm(`Delete loading screen "${s.title}"?`)) return;
                  setWorking(true);
                  void deleteLoadingScreen(s.id)
                    .then(async () => { setScreens((prev) => prev.filter((x) => x.id !== s.id)); toast.success("Loading screen deleted"); await load(); })
                    .catch((e) => toast.error(e instanceof Error ? e.message : "Delete failed"))
                    .finally(() => setWorking(false));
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
  const [audience, setAudience] = useState<"everybody" | "specific">("everybody");
  const [targets, setTargets] = useState<GamePlayer[]>([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GamePlayer[]>([]);
  const [searching, setSearching] = useState(false);

  const search = async (q: string) => {
    setQuery(q);
    if (q.trim().length < 2) { setResults([]); return; }
    setSearching(true);
    try {
      const data = await searchGamePlayers(q.trim());
      setResults((data.players ?? []).filter((pl) => !targets.some((t) => t.accountId === pl.accountId)));
    } catch { setResults([]); } finally { setSearching(false); }
  };

  const load = async () => {
    try {
      const data = await listAnnouncements();
      setItems(data.announcements ?? []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load announcements");
    }
  };
  useEffect(() => { void load(); }, []);

  const pick = (file: File | null) => {
    setImage(file);
    setPreview(file ? URL.createObjectURL(file) : null);
  };

  const publish = async () => {
    if (!title.trim() || !body.trim()) return;
    if (audience === "specific" && targets.length === 0) {
      toast.error("Pick at least one player, or switch to Everybody");
      return;
    }
    setWorking(true);
    try {
      const data = await publishAnnouncement(
        title.trim(), body.trim(), image,
        audience === "specific" ? targets.map((t) => t.accountId) : undefined
      );
      toast.success(
        audience === "specific"
          ? `Announcement sent instantly to ${targets.length} player${targets.length === 1 ? "" : "s"}`
          : `Announcement sent instantly to everybody${typeof data.delivered === "number" ? ` (${data.delivered} online now)` : ""}`
      );
      setTitle(""); setBody(""); pick(null); setTargets([]); setQuery(""); setResults([]);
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
            <div style={{ display: "flex", gap: 8 }}>
              <Button type="button" variant={audience === "everybody" ? "default" : "outline"}
                className="rounded-full" onClick={() => setAudience("everybody")}>
                Everybody
              </Button>
              <Button type="button" variant={audience === "specific" ? "default" : "outline"}
                className="rounded-full" onClick={() => setAudience("specific")}>
                Specific players
              </Button>
            </div>
            {audience === "specific" ? (
              <div style={{ display: "grid", gap: 8 }}>
                <Input value={query} onChange={(e) => void search(e.target.value)}
                  placeholder="Search players by username…" className="h-11 rounded-2xl" />
                {searching ? <p>Searching…</p> : null}
                {results.map((pl) => (
                  <Button key={pl.accountId} type="button" variant="outline" className="rounded-full"
                    onClick={() => { setTargets([...targets, pl]); setResults(results.filter((r) => r.accountId !== pl.accountId)); }}>
                    <GameAvatar profileImage={pl.profileImage} name={pl.displayName || pl.username} size={24} /> + @{pl.username} (#{pl.accountId})
                  </Button>
                ))}
                {targets.length > 0 ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {targets.map((t) => (
                      <Button key={t.accountId} type="button" variant="secondary" className="rounded-full"
                        onClick={() => setTargets(targets.filter((x) => x.accountId !== t.accountId))}>
                        <GameAvatar profileImage={t.profileImage} name={t.displayName || t.username} size={24} /> @{t.username} ✕
                      </Button>
                    ))}
                  </div>
                ) : <p>No players selected yet.</p>}
              </div>
            ) : null}
            <Input type="file" accept="image/png,image/jpeg" className="h-11 rounded-2xl"
              onChange={(e) => pick(e.target.files?.[0] ?? null)} />
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Announcement preview" style={{ width: "100%", borderRadius: 16 }} />
            ) : null}
            <Button disabled={working || !title.trim() || !body.trim() || (audience === "specific" && targets.length === 0)}
              className="rounded-full font-black" onClick={() => void publish()}>
              {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <Megaphone className="h-4 w-4" />}
              {audience === "specific" ? `Send to ${targets.length} selected player${targets.length === 1 ? "" : "s"}` : "Send to all players"}
            </Button>
          </div>
        </article>
        {items.map((a) => (
          <article key={a.announcementId}>
            {a.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={a.imageUrl} alt={a.title} onError={(e) => retryViaCmo(e, a.imageUrl)} style={{ width: "100%", borderRadius: 16, marginBottom: 12 }} />
            ) : null}
            <h3>{a.title}</h3>
            <p>{a.body} · {new Date(a.createdAt).toLocaleString()}
              {a.targetAccountIds && a.targetAccountIds.length > 0
                ? ` · → ${a.targetAccountIds.length} specific player${a.targetAccountIds.length === 1 ? "" : "s"}`
                : " · → everybody"}
            </p>
            <div className="fluxrec-admin-row">
              <Button variant="destructive" className="rounded-full" disabled={working}
                onClick={() => {
                  if (!window.confirm(`Delete announcement "${a.title}"?`)) return;
                  setWorking(true);
                  void deleteAnnouncement(a.announcementId)
                    .then(async () => { setItems((prev) => prev.filter((x) => x.announcementId !== a.announcementId)); toast.success("Announcement deleted"); await load(); })
                    .catch((e) => toast.error(e instanceof Error ? e.message : "Delete failed"))
                    .finally(() => setWorking(false));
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

function BanProposalsList() {
  const [items, setItems] = useState<BanProposal[]>([]);
  const load = () => listBanProposals().then((d) => setItems(d.proposals)).catch(() => setItems([]));
  useEffect(() => { void load(); }, []);
  if (!items.length) return <p className="fluxrec-admin-empty">No ban proposals.</p>;
  return (
    <div>
      {items.map((p) => (
        <article key={p.id} className="fluxrec-admin-card">
          <strong>@{p.target_username}</strong> — {p.reason} ({p.duration_minutes === 0 ? "permanent" : `${p.duration_minutes} min`}) · {p.status}
          {p.status === "pending" ? (
            <div className="fluxrec-admin-row">
              <Button variant="destructive" className="rounded-full" onClick={() => void reviewBanProposal(p.id, "confirm").then(async () => { toast.success("Ban confirmed"); await load(); }).catch((e) => toast.error(e instanceof Error ? e.message : "Review failed"))}>Confirm ban</Button>
              <Button variant="outline" className="rounded-full" onClick={() => void reviewBanProposal(p.id, "decline").then(async () => { toast.success("Proposal declined"); await load(); }).catch((e) => toast.error(e instanceof Error ? e.message : "Review failed"))}>Decline</Button>
            </div>
          ) : null}
        </article>
      ))}
    </div>
  );
}


function TrollManager({
  selected,
  run,
  working,
}: {
  selected: GamePlayer | null;
  run: (key: string, action: () => Promise<unknown>, success: string) => Promise<void>;
  working: string | null;
}) {
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<SpectatePreview | null>(null);
  if (!selected)
    return <p className="fluxrec-admin-empty">Search and select a player above to troll them.</p>;
  const name = selected.username;
  const act = (action: TrollAction, label: string) =>
    void run(`troll-${action}`, () => trollAction(name, action, message.trim() || undefined), `${label} sent to @${name}`);
  const buttons: Array<{ action: TrollAction; label: string }> = [
    { action: "jumpscare", label: "Jumpscare screen" },
    { action: "warn", label: "Warning popup" },
    { action: "kick_dorm", label: "Kick to dorm" },
    { action: "mute", label: "Mute voice 1h" },
    { action: "unmute", label: "Unmute" },
    { action: "logout", label: "Force logout" },
    { action: "refresh", label: "Force refresh" },
    { action: "gift_bomb", label: "Gift bomb" },
    { action: "fly_on", label: "Give fly" },
    { action: "fly_off", label: "Remove fly" },
    { action: "makerpen_on", label: "Give Maker Pen" },
    { action: "makerpen_off", label: "Remove Maker Pen" },
    { action: "freeze", label: "Freeze" },
    { action: "unfreeze", label: "Unfreeze" },
    { action: "screenshot", label: "Spectate screenshot" },
  ];
  return (
    <div className="fluxrec-admin-grid">
      <article>
        <h3><Ghost className="h-5 w-5" /> Troll @{name}</h3>
        <p>Optional custom message for jumpscare / warning / kick / gift.</p>
        <div style={{ display: "grid", gap: 10 }}>
          <Input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Custom message (optional)" maxLength={500} className="h-11 rounded-2xl" />
          <div className="fluxrec-admin-row" style={{ flexWrap: "wrap" }}>
            {buttons.map((b) => (
              <Button key={b.action} variant="outline" disabled={working !== null} className="rounded-full font-black"
                onClick={() => act(b.action, b.label)}>
                {b.action === "jumpscare" ? <Ghost className="h-4 w-4" /> : b.action === "mute" ? <VolumeX className="h-4 w-4" /> : b.action === "logout" ? <LogOut className="h-4 w-4" /> : b.action === "gift_bomb" ? <Gift className="h-4 w-4" /> : null}
                {b.label}
              </Button>
            ))}
          </div>
        </div>
      </article>
      <article>
        <h3><Eye className="h-5 w-5" /> Spectate preview</h3>
        <p>Live presence, current room and latest in-game photos. No live screen stream exists server-side — the game renders locally and never uploads frames.</p>
        <Button disabled={working !== null} className="rounded-full font-black"
          onClick={() => void run("spectate", async () => setPreview(await spectatePlayer(name)), `Preview loaded for @${name}`)}>
          <Eye className="h-4 w-4" /> Preview @{name}
        </Button>
        {preview ? (
          <div style={{ marginTop: 12, display: "grid", gap: 10 }}>
            <p style={{ margin: 0 }}>
              {preview.online ? "Online" : "Offline"}
              {preview.room ? ` · in ${preview.room.name} (#${preview.room.roomId})` : " · no room"}
            </p>
            {preview.photos.length ? (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                {preview.photos.map((ph, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={ph.id ?? i} src={ph.imageUrl} alt={`@${name} photo`} onError={(e) => retryViaCmo(e, ph.imageUrl)} style={{ width: "100%", borderRadius: 12 }} />
                ))}
              </div>
            ) : (
              <p style={{ margin: 0 }}>No in-game photos yet.</p>
            )}
          </div>
        ) : null}
      </article>
    </div>
  );
}
