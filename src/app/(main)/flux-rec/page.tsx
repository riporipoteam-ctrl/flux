"use client";

import Link from "next/link";

import { SafeImg } from "@/components/shared/safe-img";
import { FLUXREC_MARK_DATA_URL } from "@/components/shared/fluxrec-mark";
import { MediaLightbox } from "@/components/posts/media-lightbox";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  Flame,
  Gamepad2,
  Globe,
  Heart,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  Play,
  Send,
  Star,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { XHeader, XPage } from "@/components/x/x-ui";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/auth-context";
import {
  fetchFluxRecRooms,
  fetchFluxRecStats,
  type FluxRecStats,
  fetchLinkedPhotos,
  fetchLinkedRooms,
  fetchShop,
  formatCompact,
  postPhotoToFeed,
  setPhotoVisibility,
  purchaseShopItem,
  type FluxRecPhoto,
  type FluxRecRoom,
  type FluxRecShop,
  type FluxRecShopItemId,
} from "@/data/flux-rec-rooms";
import {
  buyTokenPack,
  clearStoredFluxToken,
  ensureFluxConnection,
  readStoredFluxAccount,
  exchangePairingCode,
  getFluxSocialMe,
  linkWithCredentials,
  readStoredFluxToken,
  storeFluxToken,
  syncGameAvatarToProfile,
  TOKEN_PACKS,
  type FluxSocialLinkedAccount,
  type TokenPackId,
} from "@/services/fluxrec-pairing";
import { refreshFluxLink } from "@/hooks/use-flux-link";

function RoomCard({ room, onOpen }: { room: FluxRecRoom; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="frx-card" aria-label={`Open ${room.name}`}>
      <div className="frx-thumb">
        {room.imageUrl ? (
          <SafeImg src={room.imageUrl} alt={room.name} />
        ) : (
          <div className="frx-thumb-fallback">
            <Gamepad2 className="h-10 w-10 text-white/30" />
          </div>
        )}
        {room.isRRO ? <span className="frx-rro">RRO</span> : null}
        {room.isPrivate ? (
          <span className="frx-rro" style={{ left: "auto", right: 10 }}>
            Private
          </span>
        ) : null}
        {room.maxPlayers > 0 ? (
          <span className="frx-maxp">
            <Users className="h-3.5 w-3.5" /> up to {room.maxPlayers}
          </span>
        ) : null}
      </div>
      <div className="frx-body">
        <h3>{room.name}</h3>
        {room.creatorName ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: 12.5,
              opacity: 0.85,
              margin: "2px 0 4px",
            }}
          >
            {room.creatorAvatarUrl ? (
              <SafeImg
                src={room.creatorAvatarUrl}
                alt=""
                fallbackSrc={null}
                hideOnError
                style={{ width: 18, height: 18, borderRadius: "50%", objectFit: "cover" }}
              />
            ) : null}
            <span>by {room.creatorName}</span>
          </div>
        ) : null}
        <p>{room.description || "A Flux Rec room."}</p>
        <div className="frx-stats">
          <span title="Visits"><Users className="h-3.5 w-3.5" /> {formatCompact(room.visits)} visits</span>
          <span title="Cheers"><Heart className="h-3.5 w-3.5" /> {formatCompact(room.cheers)} cheers</span>
        </div>
      </div>
    </button>
  );
}

function RoomDetail({ room, onClose }: { room: FluxRecRoom; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto p-0">
        <DialogTitle className="sr-only">{room.name}</DialogTitle>
        <div className="frx-detail-hero">
          {room.imageUrl ? (
            <SafeImg src={room.imageUrl} alt={room.name} />
          ) : (
            <div className="frx-thumb-fallback">
              <Gamepad2 className="h-16 w-16 text-white/30" />
            </div>
          )}
          <button type="button" onClick={onClose} aria-label="Close" className="frx-detail-close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="frx-detail-body">
          <h2>{room.name}</h2>
          {room.isRRO ? <span className="frx-tag" style={{ marginBottom: 10, display: "inline-block" }}>Official RRO room</span> : null}
          {room.creatorName ? (
            <p style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              {room.creatorAvatarUrl ? (
                <SafeImg
                  src={room.creatorAvatarUrl}
                  alt=""
                  fallbackSrc={null}
                  hideOnError
                  style={{ width: 24, height: 24, borderRadius: "50%", objectFit: "cover" }}
                />
              ) : null}
              <span>Created by {room.creatorName}</span>
              {room.isPrivate ? <span className="frx-tag">Private</span> : null}
            </p>
          ) : null}
          <p>{room.description || "A Flux Rec room."}</p>
          <div className="frx-detail-stats">
            <div><strong>{formatCompact(room.visits)}</strong><span>Visits</span></div>
            <div><strong>{formatCompact(room.cheers)}</strong><span>Cheers</span></div>
            <div><strong>{formatCompact(room.favorites)}</strong><span>Favorites</span></div>
            <div><strong>{room.maxPlayers || "–"}</strong><span>Max players</span></div>
          </div>
          {room.tags.length > 0 ? (
            <div className="frx-tags">
              {room.tags.map((t) => (
                <span key={t} className="frx-tag">{t}</span>
              ))}
            </div>
          ) : null}
          <button type="button" className="frx-play-btn" disabled>
            <Play className="h-5 w-5 fill-current" /> Play in Flux Rec
          </button>
          <p className="frx-note">Open Flux Rec on your PC to jump into this room.</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PairDialog({
  open,
  onClose,
  onLinked,
  defaultUsername,
}: {
  open: boolean;
  onClose: () => void;
  onLinked: (token: string, account: FluxSocialLinkedAccount) => void;
  defaultUsername?: string;
}) {
  const [mode, setMode] = useState<"credentials" | "code">("credentials");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (open && defaultUsername) setUsername((u) => u || defaultUsername);
  }, [open, defaultUsername]);

  const finish = async (token: string) => {
    storeFluxToken(token);
    const me = await getFluxSocialMe(token);
    onLinked(token, me);
    setCode("");
    setPassword("");
    onClose();
  };

  const submitCredentials = async () => {
    setErr(null);
    setBusy(true);
    try {
      const result = await linkWithCredentials(username, password);
      await finish(result.token);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Linking failed.");
    } finally {
      setBusy(false);
    }
  };

  const submitCode = async () => {
    setErr(null);
    setBusy(true);
    try {
      const result = await exchangePairingCode(code);
      await finish(result.token);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Linking failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setCode("");
          setPassword("");
          setErr(null);
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-md">
        <DialogTitle>Connect Flux Rec account</DialogTitle>
        {mode === "credentials" ? (
          <>
            <p className="mt-2 text-[15px] leading-6 text-foreground/80">
              Sign in with your <strong>Flux Rec username and password</strong> —
              the same ones you use in the game. Your rooms, photos, tokens and
              profile picture sync straight over.
            </p>
            <div className="frx-cred-col">
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Flux Rec username"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-label="Flux Rec username"
              />
              <input
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                type="password"
                autoComplete="current-password"
                aria-label="Flux Rec password"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && username.trim() && password && !busy)
                    void submitCredentials();
                }}
              />
            </div>
            {err ? <p className="frx-dialog-err">{err}</p> : null}
            <button
              type="button"
              className="frx-play-btn"
              disabled={!username.trim() || !password || busy}
              onClick={() => void submitCredentials()}
            >
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Link2 className="h-5 w-5" />}
              Connect account
            </button>
            <button
              type="button"
              className="frx-dialog-alt"
              onClick={() => {
                setErr(null);
                setMode("code");
              }}
            >
              Use a pairing code from the game instead
            </button>
          </>
        ) : (
          <>
            <p className="mt-2 text-[15px] leading-6 text-foreground/80">
              In Flux Rec, open <strong>Settings → Connect Flux account</strong> and
              enter the 6-digit code shown there.
            </p>
            <div className="frx-code-row">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="••••••"
                inputMode="numeric"
                aria-label="6-digit pairing code"
                onKeyDown={(e) => { if (e.key === "Enter" && code.length === 6 && !busy) void submitCode(); }}
              />
            </div>
            {err ? <p className="frx-dialog-err">{err}</p> : null}
            <button
              type="button"
              className="frx-play-btn"
              disabled={code.length !== 6 || busy}
              onClick={() => void submitCode()}
            >
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Link2 className="h-5 w-5" />}
              Link accounts
            </button>
            <button
              type="button"
              className="frx-dialog-alt"
              onClick={() => {
                setErr(null);
                setMode("credentials");
              }}
            >
              Sign in with username and password instead
            </button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SkeletonGrid() {
  return (
    <div className="frx-grid">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="frx-skel">
          <div className="frx-skel-thumb" />
          <div style={{ padding: 16 }}>
            <div style={{ height: 18, width: "60%", borderRadius: 6, background: "var(--xx-hover)" }} />
            <div style={{ height: 12, width: "90%", borderRadius: 6, background: "var(--xx-hover)", marginTop: 10 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function FluxRecPage() {
  const { user, profile, refreshProfile } = useAuth();
  const [rooms, setRooms] = useState<FluxRecRoom[]>([]);
  const [roomsError, setRoomsError] = useState(false);
  const [gameStats, setGameStats] = useState<FluxRecStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<FluxRecRoom | null>(null);
  const [pairOpen, setPairOpen] = useState(false);
  const [token, setToken] = useState<string | null>(() => readStoredFluxToken());
  const [linked, setLinked] = useState<FluxSocialLinkedAccount | null>(() => readStoredFluxAccount());
  const [myRooms, setMyRooms] = useState<FluxRecRoom[]>([]);
  const [myPhotos, setMyPhotos] = useState<FluxRecPhoto[]>([]);
  const [mineLoading, setMineLoading] = useState(false);
  // Flux-site shop: Plus and room boosts for game tokens.
  const [shop, setShop] = useState<FluxRecShop | null>(null);
  const [buyBusy, setBuyBusy] = useState<FluxRecShopItemId | null>(null);
  const [packBusy, setPackBusy] = useState<TokenPackId | null>(null);
  const [buyError, setBuyError] = useState<string | null>(null);
  const [buyDone, setBuyDone] = useState<string | null>(null);
  // Posting a private photo to the feed: which photo + its text.
  const [postingId, setPostingId] = useState<string | null>(null);
  const [postText, setPostText] = useState("");
  const [postBusy, setPostBusy] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const [photoView, setPhotoView] = useState<number | null>(null);
  const [roomTab, setRoomTab] = useState<"public" | "mine" | "rro">("public");

  const handlePostPhoto = useCallback(async (photo: FluxRecPhoto) => {
    if (!user?.uid || postBusy) return;
    setPostBusy(true);
    setPostError(null);
    try {
      await postPhotoToFeed(photo, user.uid, postText, token ?? undefined);
      setMyPhotos((prev) =>
        prev.map((p) =>
          p.id === photo.id ? { ...p, visibility: "public", postedToFeed: true } : p
        )
      );
      setPostingId(null);
      setPostText("");
    } catch {
      setPostError("Couldn't post that photo — try again in a bit.");
    } finally {
      setPostBusy(false);
    }
  }, [user?.uid, postBusy, postText, token]);

  const handleToggleVisibility = useCallback(async (photo: FluxRecPhoto) => {
    if (!token) return;
    const next = photo.visibility === "public" ? "private" : "public";
    if (await setPhotoVisibility(token, photo.id, next)) {
      setMyPhotos((prev) => prev.map((p) => (p.id === photo.id ? { ...p, visibility: next } : p)));
    }
  }, [token]);

  const loadRooms = useCallback(async () => {
    const r = await fetchFluxRecRooms();
    if (r === null) {
      setRoomsError(true);
    } else {
      setRooms(r);
      setRoomsError(false);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let alive = true;
    void loadRooms();
    // Online count is live presence: refresh it on a timer and on focus.
    // (Was fetched once on mount, so "online now" froze at page-load value
    // for as long as the tab stayed open.)
    const loadStats = () => { void fetchFluxRecStats().then((st) => { if (alive && st) setGameStats(st); }); };
    loadStats();
    const statsTimer = window.setInterval(loadStats, 30000);
    const onFocus = () => { if (alive) { void loadRooms(); loadStats(); } };
    window.addEventListener("focus", onFocus);
    // Permanent connection: signed in = connected. Validate/re-issue the
    // session silently; transient errors never disconnect (the old code
    // cleared the token on ANY /me error, incl. quota 429s).
    void ensureFluxConnection().then((me) => {
      if (!alive) return;
      if (me) { setLinked(me); setToken(readStoredFluxToken()); }
    });
    return () => { alive = false; window.clearInterval(statsTimer); window.removeEventListener("focus", onFocus); };
  }, [loadRooms]);

  // The launcher links here with `?link=fluxrec`; open the same pairing dialog
  // as the page button and remove the one-shot parameter from browser history.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("link") !== "fluxrec") return;
    setPairOpen(true);
    url.searchParams.delete("link");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);

  const loadMine = useCallback(
    async (t: string) => {
      setMineLoading(true);
      try {
        const [r, p, s] = await Promise.all([
          fetchLinkedRooms(t),
          fetchLinkedPhotos(t),
          fetchShop(t),
        ]);
        setMyRooms(r);
        setMyPhotos(p);
        setShop(s);
      } finally {
        setMineLoading(false);
      }
    },
    []
  );

  const loadedTokenRef = useRef<string | null>(null);
  useEffect(() => {
    if (token && linked && loadedTokenRef.current !== token) {
      loadedTokenRef.current = token;
      void loadMine(token);
    }
  }, [token, linked, loadMine]);

  useEffect(() => {
    if (!user?.uid) return;
    let alive = true;
    void ensureFluxConnection().then((me) => {
      if (!alive || !me) return;
      setLinked(me);
      setToken(readStoredFluxToken());
    });
    return () => { alive = false; };
  }, [user?.uid]);

  // Profile picture sync: the Flux avatar is exactly the in-game one. Runs
  // whenever the linked account is known, so outfit changes in game follow.
  useEffect(() => {
    if (!user?.uid || !linked?.profileImage) return;
    void syncGameAvatarToProfile(user.uid, linked.profileImage, profile?.avatarUrl).then(
      (changed) => {
        if (changed) void refreshProfile();
      }
    );
  }, [user?.uid, linked?.profileImage, profile?.avatarUrl, refreshProfile]);

  const handleLinked = useCallback(
    (t: string, account: FluxSocialLinkedAccount) => {
      setToken(t);
      setLinked(account);
      refreshFluxLink();
      // Keep the Firestore profile pointing at the same game account, so
      // profile tokens/photos and this page never show different accounts.
      if (user?.uid && account.accountId) {
        void (async () => {
          try {
            const { doc, setDoc } = await import("firebase/firestore");
            const { db } = await import("@/lib/firebase");
            await setDoc(
              doc(db, "users", user.uid),
              { fluxRecAccountId: account.accountId },
              { merge: true }
            );
          } catch { /* profile sync retries on next sign-in */ }
        })();
      }
    },
    [user?.uid]
  );


  const handleBuy = useCallback(async (item: FluxRecShopItemId) => {
    if (!token || buyBusy) return;
    setBuyBusy(item);
    setBuyError(null);
    setBuyDone(null);
    const result = await purchaseShopItem(token, item);
    setBuyBusy(null);
    if (!result.ok) {
      setBuyError(
        result.error === "insufficient_funds"
          ? "Not enough game tokens for that — earn more in Flux Rec first."
          : result.error === "already_owned"
            ? "You already have Flux Rec+."
            : result.error === "price changed"
              ? "The price just changed — reloading the shop."
              : "Couldn't complete that purchase — try again in a bit."
      );
      if (result.error === "price changed") {
        const fresh = await fetchShop(token);
        setShop(fresh);
      }
      return;
    }
    const bought = shop?.items.find((i) => i.id === item);
    setBuyDone(
      bought
        ? item === "plus"
          ? "Flux Rec+ is yours — it shows up in the game right away."
          : `${bought.name} added — your boosts are ready in the game.`
        : "Purchase complete — it shows up in the game right away."
    );
    setShop((prev) =>
      prev
        ? {
            ...prev,
            tokens: result.purchase.tokens ?? prev.tokens,
            hasPlus: result.purchase.hasPlus,
            plusUntil: result.purchase.plusUntil,
          }
        : prev
    );
  }, [token, buyBusy, shop]);

  const handleBuyPack = useCallback(async (packId: TokenPackId) => {
    if (packBusy) return;
    setPackBusy(packId);
    setBuyError(null);
    setBuyDone(null);
    try {
      const result = await buyTokenPack(packId);
      const pack = TOKEN_PACKS.find((p) => p.id === packId);
      setBuyDone(
        `${formatCompact(pack?.tokens ?? 0)} tokens added — your game balance is now ${formatCompact(result.tokens)}.`
      );
      setShop((prev) => (prev ? { ...prev, tokens: result.tokens } : prev));
      await refreshProfile();
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      setBuyError(
        message.includes("Not enough Flux Coins")
          ? message
          : message.includes("Sign in with your Flux Rec account")
            ? message
            : "Couldn't complete that token purchase — try again in a bit."
      );
    } finally {
      setPackBusy(null);
    }
  }, [packBusy, refreshProfile]);

  const totalVisits = rooms.reduce((n, r) => n + r.visits, 0);

  // Public Rooms = every public player-made room from EVERY creator, with
  // real player rooms first. Seeded base templates are public too, so they
  // stay listed after them instead of burying other players' rooms under
  // 13 templates and 28 RRO rooms in one undifferentiated grid (which is
  // why other players' rooms looked missing). RRO gets its own tab.
  const isTemplate = (r: FluxRecRoom) => r.tags.includes("base");
  const publicRooms = rooms
    .filter((r) => !r.isRRO)
    .sort(
      (a, b) =>
        Number(isTemplate(a)) - Number(isTemplate(b)) ||
        b.cheers - a.cheers ||
        b.visits - a.visits
    );
  const rroRooms = rooms.filter((r) => r.isRRO);
  // My Rooms = the linked account's own rooms incl. private ones. Merge in
  // the public-feed copy of each room so counts/creator survive even if one
  // endpoint lags the other; the linked list wins on privacy flags.
  const myRoomsMerged = (() => {
    const byId = new Map<number, FluxRecRoom>();
    for (const r of myRooms) byId.set(r.roomId, r);
    for (const r of rooms) {
      if (linked?.accountId && r.creatorAccountId === linked.accountId) {
        const own = byId.get(r.roomId);
        byId.set(
          r.roomId,
          own
            ? {
                ...r,
                ...own,
                visits: Math.max(own.visits, r.visits),
                cheers: Math.max(own.cheers, r.cheers),
                favorites: Math.max(own.favorites, r.favorites),
                creatorName: own.creatorName ?? r.creatorName,
                creatorAvatarUrl: own.creatorAvatarUrl ?? r.creatorAvatarUrl,
              }
            : r
        );
      }
    }
    return [...byId.values()].sort((a, b) => b.visits - a.visits);
  })();
  const tabRooms =
    roomTab === "public" ? publicRooms : roomTab === "rro" ? rroRooms : myRoomsMerged;

  return (
    <XPage className="frx-page">
      <XHeader
        title="Flux Rec"
        subtitle="Rooms, photos and your game account"
        icon={Gamepad2}
        hideOnMobile
      />

      {/* Hero — real Flux Rec logo */}
      <section className="frx-hero">
        <div className="frx-hero-logo" role="img" aria-label="Flux Rec">
          <img src={FLUXREC_MARK_DATA_URL} width={92} height={92} alt="Flux Rec" />
        </div>
        <div className="frx-hero-text">
          <p className="frx-hero-kicker">The public Rec Room revival</p>
          <h1>Welcome to Flux Rec</h1>
          <p>
            Ripo Team&apos;s public revival of Rec Room — the social hangout, the
            games, the maker pen chaos, all running on our own servers. Browse live
            rooms below — your own rooms and photos are right here, connected
            automatically when you sign in.
          </p>
          <div className="frx-hero-actions">
            {user || linked ? (
              <span className="frx-linked">
                <span className="dot" />
                Connected as {linked?.displayName || linked?.username || profile?.displayName || profile?.username || "you"}
              </span>
            ) : (
              <Link className="frx-connect-btn" href="/login?next=/flux-rec">
                <Link2 className="h-4 w-4" /> Sign in
              </Link>
            )}
            <span className="frx-hero-live">
              <Users className="h-4 w-4" />
              {loading
                ? "…"
                : roomsError
                  ? "Room stats unavailable right now"
                  : `${formatCompact(totalVisits)} visits across ${rooms.length} rooms${gameStats && gameStats.playersOnline !== null ? ` · ${gameStats.playersOnline} online now` : ""}`}
            </span>
          </div>
        </div>
      </section>

      {/* Rooms — Public (all players), My Rooms (own, incl. private), RRO */}
      <section className="frx-section">
        <div className="frx-section-head">
          <h2>Rooms</h2>
          <span>
            {loading
              ? "Loading…"
              : roomsError
                ? ""
                : `${publicRooms.length} public · ${rroRooms.length} RRO`}
          </span>
        </div>
        <div
          role="tablist"
          aria-label="Room lists"
          style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "4px 0 14px" }}
        >
          {(
            [
              ["public", `Public Rooms (${publicRooms.length})`],
              ["mine", `My Rooms (${myRoomsMerged.length})`],
              ["rro", `RRO (${rroRooms.length})`],
            ] as const
          ).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={roomTab === tab}
              onClick={() => setRoomTab(tab)}
              style={{
                padding: "7px 14px",
                borderRadius: 999,
                border: "1px solid var(--xx-line, rgba(127,127,127,.35))",
                background: roomTab === tab ? "var(--flux-rec-blue, #0ea5e9)" : "transparent",
                color: roomTab === tab ? "#ffffff" : "var(--foreground, #111827)",
                fontWeight: 600,
                fontSize: 13.5,
                lineHeight: 1.25,
                minHeight: 34,
                whiteSpace: "nowrap",
                flexShrink: 0,
                cursor: "pointer",
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {roomTab === "mine" && !linked ? (
          <p className="frx-empty">
            Sign in to see your own rooms here — including your private ones.
          </p>
        ) : roomTab === "mine" && mineLoading && myRoomsMerged.length === 0 ? (
          <SkeletonGrid />
        ) : loading && tabRooms.length === 0 ? (
          <SkeletonGrid />
        ) : roomsError && tabRooms.length === 0 ? (
          <p className="frx-empty">
            Couldn&apos;t reach the game backend — stats would be wrong, so
            nothing is shown.{" "}
            <button type="button" className="frx-retry" onClick={() => void loadRooms()}>
              Try again
            </button>
          </p>
        ) : tabRooms.length === 0 ? (
          <p className="frx-empty">
            {roomTab === "mine"
              ? "No rooms on your Flux Rec account yet."
              : roomTab === "rro"
                ? "No official RRO rooms right now."
                : "No public rooms yet — be the first to build one in Flux Rec."}
          </p>
        ) : (
          <div className="frx-grid">
            {tabRooms.map((room) => (
              <RoomCard key={room.id} room={room} onOpen={() => setSelected(room)} />
            ))}
          </div>
        )}
      </section>

      {/* Linked account: my photos */}
      {linked ? (
        <section className="frx-section">
          <div className="frx-section-head">
            <h2><Camera className="mr-1 inline h-4 w-4" /> Your in-game photos</h2>
            <span>{mineLoading ? "Loading…" : `${myPhotos.length} photos`}</span>
          </div>
          {mineLoading ? (
            <p className="frx-empty">Loading…</p>
          ) : myPhotos.length === 0 ? (
            <p className="frx-empty">
              <ImageIcon className="mr-1 inline h-4 w-4" />
              Photos you snap in Flux Rec will show up here.
            </p>
          ) : (
            <div className="frx-photo-grid">
              {myPhotos.map((p, photoIndex) => (
                <figure key={p.id} className="frx-photo">
                  <button
                    type="button"
                    className="frx-photo-open"
                    onClick={() => setPhotoView(photoIndex)}
                    aria-label="View photo"
                  >
                    <SafeImg src={p.url} alt={p.caption || "In-game photo"} title={p.caption} />
                  </button>
                  <figcaption>
                    <span className={`frx-photo-vis frx-photo-vis-${p.visibility}`}>
                      {p.visibility === "public" ? (
                        <><Globe className="h-3 w-3" /> Public</>
                      ) : (
                        <><Lock className="h-3 w-3" /> Private — only you</>
                      )}
                    </span>
                    {p.visibility === "private" && !p.postedToFeed ? (
                      postingId === p.id ? (
                        <span className="frx-photo-post">
                          <input
                            value={postText}
                            onChange={(e) => setPostText(e.target.value)}
                            placeholder="Say something about this photo…"
                            aria-label="Post text"
                          />
                          <button
                            type="button"
                            disabled={postBusy}
                            onClick={() => void handlePostPhoto(p)}
                          >
                            <Send className="h-3.5 w-3.5" /> {postBusy ? "Posting…" : "Post"}
                          </button>
                          <button type="button" onClick={() => { setPostingId(null); setPostText(""); }}>
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="frx-photo-post-btn"
                          onClick={() => { setPostingId(p.id); setPostText(p.caption || ""); setPostError(null); }}
                        >
                          <Send className="h-3.5 w-3.5" /> Post to feed
                        </button>
                      )
                    ) : p.postedToFeed ? (
                      <span className="frx-photo-posted">Posted to feed</span>
                    ) : null}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
          {postError ? <p className="frx-empty" role="alert">{postError}</p> : null}
          <MediaLightbox
            open={photoView !== null}
            urls={myPhotos.map((p) => p.url)}
            index={photoView ?? 0}
            onClose={() => setPhotoView(null)}
            onIndex={setPhotoView}
            caption={photoView !== null ? myPhotos[photoView]?.caption : undefined}
            actions={
              photoView !== null && myPhotos[photoView] ? (
                <>
                  {!myPhotos[photoView].postedToFeed ? (
                    <button
                      type="button"
                      className="flux-lightbox-action primary"
                      disabled={postBusy}
                      onClick={() => void handlePostPhoto(myPhotos[photoView])}
                    >
                      <Send className="h-4 w-4" /> {postBusy ? "Publishing…" : "Publish to feed"}
                    </button>
                  ) : (
                    <span className="flux-lightbox-action">Posted to feed</span>
                  )}
                  <button
                    type="button"
                    className="flux-lightbox-action"
                    onClick={() => void handleToggleVisibility(myPhotos[photoView])}
                  >
                    {myPhotos[photoView].visibility === "public" ? (
                      <><Lock className="h-4 w-4" /> Make private</>
                    ) : (
                      <><Globe className="h-4 w-4" /> Make public</>
                    )}
                  </button>
                </>
              ) : null
            }
          />
        </section>
      ) : null}

      {/* Linked account: Plus & boosts shop (game tokens) */}
      {linked ? (
        <section className="frx-section">
          <div className="frx-section-head">
            <h2><Star className="mr-1 inline h-4 w-4" /> Plus &amp; boosts</h2>
            <span>{shop ? `${formatCompact(shop.tokens)} tokens` : mineLoading ? "Loading…" : ""}</span>
          </div>
          {shop === null ? (
            <p className="frx-empty">Couldn&apos;t load the shop — check your link and try again.</p>
          ) : (
            <>
              <p className="frx-empty">
                Buy with your in-game tokens — no real money. Purchases sync into the game live, no restart needed.
              </p>
              {shop.hasPlus && shop.plusUntil ? (
                <p className="frx-empty">
                  Flux Rec+ is active until {new Date(shop.plusUntil).toLocaleDateString()}.
                </p>
              ) : null}
              <div className="frx-shop-grid">
                {shop.items.map((item) => {
                  const plusUnavailable = item.id === "plus" && shop.plusPrice === null;
                  const alreadyPlus = item.id === "plus" && shop.hasPlus;
                  const afford = shop.tokens >= item.price;
                  const disabled = buyBusy !== null || plusUnavailable || alreadyPlus || !afford;
                  return (
                    <div key={item.id} className="frx-shop-card">
                      <h3>{item.name}</h3>
                      <p>{item.description}</p>
                      <div className="frx-shop-price">
                        {plusUnavailable ? "Unavailable" : `${formatCompact(item.price)} tokens`}
                      </div>
                      <button
                        type="button"
                        className="frx-shop-buy"
                        disabled={disabled}
                        onClick={() => void handleBuy(item.id)}
                      >
                        {buyBusy === item.id
                          ? "Buying…"
                          : alreadyPlus
                            ? "Active"
                            : plusUnavailable
                              ? "Unavailable"
                              : !afford
                                ? "Not enough tokens"
                                : "Buy"}
                      </button>
                    </div>
                  );
                })}
              </div>
              <p className="frx-empty">
                Need tokens? Trade Flux Coins — you have {formatCompact(profile?.coins ?? 0)}.
                Tokens land in the game instantly.
              </p>
              <div className="frx-shop-grid">
                {TOKEN_PACKS.map((pack) => {
                  const afford = (profile?.coins ?? 0) >= pack.coins;
                  return (
                    <div key={pack.id} className="frx-shop-card">
                      <h3>{formatCompact(pack.tokens)} tokens</h3>
                      <p>Flux Rec tokens for Plus, boosts and the store.</p>
                      <div className="frx-shop-price">{formatCompact(pack.coins)} Flux Coins</div>
                      <button
                        type="button"
                        className="frx-shop-buy"
                        disabled={packBusy !== null || !afford}
                        onClick={() => void handleBuyPack(pack.id)}
                      >
                        {packBusy === pack.id ? "Buying…" : afford ? "Buy" : "Not enough coins"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
          {buyError ? <p className="frx-empty" role="alert">{buyError}</p> : null}
          {buyDone ? <p className="frx-empty">{buyDone}</p> : null}
        </section>
      ) : null}

      {/* Sign-in strip for guests */}
      {!user && !linked ? (
        <section className="frx-section">
          <div
            style={{
              border: "1px solid var(--xx-line)",
              borderRadius: 18,
              padding: 20,
              display: "flex",
              gap: 14,
              alignItems: "center",
            }}
          >
            <Star className="h-6 w-6 flex-none text-amber-400" />
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
              <strong>Sign in</strong> to see your private rooms and in-game photos
              here — you are connected automatically, no linking step.
            </p>
            <Link
              className="frx-connect-btn secondary"
              style={{ marginLeft: "auto", flex: "none" }}
              href="/login?next=/flux-rec"
            >
              <Link2 className="h-4 w-4" /> Sign in
            </Link>
          </div>
        </section>
      ) : null}

      {selected ? <RoomDetail room={selected} onClose={() => setSelected(null)} /> : null}
      <PairDialog
        open={pairOpen}
        onClose={() => setPairOpen(false)}
        onLinked={handleLinked}
        defaultUsername={profile?.username || undefined}
      />
    </XPage>
  );
}
