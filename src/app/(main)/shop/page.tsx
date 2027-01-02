"use client";

/**
 * Shop — rec.net /shop structure: left sidebar (Shop / Gifts /
 * My Items / Daily Rewards — the real Flux equivalents), promo
 * banner, category filters, product grid. Wired to existing services:
 * Flux Coins catalog (shop.ts), Plus + room boosts for game tokens and
 * token packs for Flux Coins (fluxrec-pairing + flux-rec-rooms shop).
 * No real-money/card flow anywhere. Catalog is readable signed out;
 * buying prompts sign-in.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { SafeImg } from "@/components/shared/safe-img";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Coins, Flame, Gift, Star, Trophy } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/auth-context";
import {
  claimChallenge,
  claimDailyCheckIn,
  equipItem,
  getCheckInStatus,
  getDailyChallenges,
  getOwnedItemIds,
  getShopItems,
  giftItem,
  purchaseItem,
  unequipItem,
  weekKey,
} from "@/services/shop";
import {
  fetchShop,
  formatCompact,
  purchaseShopItem,
  type FluxRecShop,
  type FluxRecShopItemId,
} from "@/data/flux-rec-rooms";
import {
  buyTokenPack,
  ensureFluxConnection,
  readStoredFluxToken,
  TOKEN_PACKS,
  type TokenPackId,
} from "@/services/fluxrec-pairing";
import type { ShopItem, UserProfile } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { searchUsers } from "@/services/users";
import { formatCount } from "@/lib/utils";
import { assetUrl } from "@/lib/asset-url";

const FILTERS = ["all", "badge", "frame", "banner", "theme", "effect", "group_deco"] as const;

export default function ShopPage() {
  const { user, profile, refreshProfile } = useAuth();
  const router = useRouter();
  const [items, setItems] = useState<ShopItem[]>([]);
  const [owned, setOwned] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [challenges, setChallenges] = useState<Awaited<ReturnType<typeof getDailyChallenges>> | null>(null);
  const [checkIn, setCheckIn] = useState<Awaited<ReturnType<typeof getCheckInStatus>> | null>(null);
  const [giftItemId, setGiftItemId] = useState<string | null>(null);
  const [giftQuery, setGiftQuery] = useState("");
  const [giftUsers, setGiftUsers] = useState<UserProfile[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [gameShop, setGameShop] = useState<FluxRecShop | null>(null);
  const [gameShopState, setGameShopState] = useState<"loading" | "ready" | "unlinked">("loading");
  const [buyBusy, setBuyBusy] = useState<FluxRecShopItemId | null>(null);
  const [packBusy, setPackBusy] = useState<TokenPackId | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const shop = await getShopItems();
      setItems(shop);
      if (user) {
        const [daily, own, ci] = await Promise.all([
          getDailyChallenges(user.uid),
          getOwnedItemIds(user.uid),
          getCheckInStatus(user.uid),
        ]);
        setChallenges(daily);
        setOwned(own);
        setCheckIn(ci);
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  // Plus & boosts shop (game tokens) — needs the linked game session.
  useEffect(() => {
    let alive = true;
    void (async () => {
      if (!user) {
        setGameShopState("unlinked");
        return;
      }
      await ensureFluxConnection().catch(() => null);
      const token = readStoredFluxToken();
      if (!token) {
        if (alive) setGameShopState("unlinked");
        return;
      }
      const shop = await fetchShop(token).catch(() => null);
      if (!alive) return;
      setGameShop(shop);
      setGameShopState(shop ? "ready" : "unlinked");
    })();
    return () => {
      alive = false;
    };
  }, [user]);

  useEffect(() => {
    if (!giftQuery.trim() || !user) {
      setGiftUsers([]);
      return;
    }
    const t = setTimeout(() => {
      searchUsers(giftQuery).then((u) =>
        setGiftUsers(u.filter((x) => x.uid !== user.uid).slice(0, 6))
      );
    }, 250);
    return () => clearTimeout(t);
  }, [giftQuery, user]);

  const filtered = useMemo(
    () => (filter === "all" ? items : items.filter((i) => i.type === filter)),
    [items, filter]
  );

  const requireSignIn = () => {
    toast.message("Sign in to buy");
    router.push("/login?next=/shop");
  };

  const buy = async (item: ShopItem) => {
    if (!user) return requireSignIn();
    if (owned.includes(item.id)) {
      toast.message("You already own this");
      return;
    }
    setBusy(item.id);
    try {
      await purchaseItem(user.uid, item.id);
      await refreshProfile();
      setOwned((o) => [...o, item.id]);
      toast.success(`Purchased ${item.name} — equipped!`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Purchase failed");
    } finally {
      setBusy(null);
    }
  };

  const equip = async (item: ShopItem) => {
    if (!user) return requireSignIn();
    setBusy(item.id);
    try {
      await equipItem(user.uid, item.id);
      await refreshProfile();
      toast.success(`Equipped ${item.name}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not equip");
    } finally {
      setBusy(null);
    }
  };

  const unequip = async (item: ShopItem) => {
    if (!user) return requireSignIn();
    setBusy(item.id);
    try {
      await unequipItem(user.uid, item.id);
      await refreshProfile();
      toast.success(`Unequipped ${item.name}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not unequip");
    } finally {
      setBusy(null);
    }
  };

  const onGift = async (to: UserProfile) => {
    if (!user || !giftItemId) return;
    setBusy(giftItemId);
    try {
      await giftItem(user.uid, to.uid, giftItemId);
      await refreshProfile();
      toast.success(`Gifted to @${to.username}`);
      setGiftItemId(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gift failed");
    } finally {
      setBusy(null);
    }
  };

  const claim = async (id: string) => {
    if (!user) return requireSignIn();
    try {
      const reward = await claimChallenge(user.uid, id);
      await refreshProfile();
      await load();
      toast.success(`+${reward} Flux Coins`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Claim failed");
    }
  };

  const onCheckIn = async () => {
    if (!user) return requireSignIn();
    setBusy("checkin");
    try {
      const res = await claimDailyCheckIn(user.uid);
      if (res.alreadyClaimed) {
        toast.message("Already checked in today");
      } else {
        toast.success(`+${res.reward} coins · ${res.streak} day streak!`);
        await refreshProfile();
      }
      setCheckIn(await getCheckInStatus(user.uid));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Check-in failed");
    } finally {
      setBusy(null);
    }
  };

  const buyGameItem = async (itemId: FluxRecShopItemId) => {
    const token = readStoredFluxToken();
    if (!token || buyBusy) return;
    setBuyBusy(itemId);
    const result = await purchaseShopItem(token, itemId);
    setBuyBusy(null);
    if (!result.ok) {
      toast.error(
        result.error === "insufficient_funds"
          ? "Not enough game tokens — earn more in Flux Rec first."
          : result.error === "already_owned"
            ? "You already have Flux Rec+."
            : "Couldn't complete that purchase — try again in a bit."
      );
      if (result.error === "price changed") setGameShop(await fetchShop(token));
      return;
    }
    const bought = gameShop?.items.find((i) => i.id === itemId);
    toast.success(
      itemId === "plus"
        ? "Flux Rec+ is yours — it shows up in the game right away."
        : `${bought?.name ?? "Boost"} added — ready in the game.`
    );
    setGameShop((prev) =>
      prev
        ? {
            ...prev,
            tokens: result.purchase.tokens ?? prev.tokens,
            hasPlus: result.purchase.hasPlus,
            plusUntil: result.purchase.plusUntil,
          }
        : prev
    );
  };

  const buyPack = async (packId: TokenPackId) => {
    if (!user) return requireSignIn();
    if (packBusy) return;
    setPackBusy(packId);
    try {
      const result = await buyTokenPack(packId);
      const pack = TOKEN_PACKS.find((p) => p.id === packId);
      toast.success(
        `${formatCompact(pack?.tokens ?? 0)} tokens added — game balance ${formatCompact(result.tokens)}.`
      );
      setGameShop((prev) => (prev ? { ...prev, tokens: result.tokens } : prev));
      await refreshProfile();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't complete that token purchase.");
    } finally {
      setPackBusy(null);
    }
  };

  const equipped = profile?.decorations || {};

  return (
    <div className="rn-page rn-shop-layout">
      <aside className="rn-side-nav" aria-label="Shop">
        <Link href="/shop" className="is-active">Shop</Link>
        <Link href="/gifts">Gifts</Link>
        <a href="#rn-my-items">My Items</a>
        <a href="#rn-daily-rewards">Daily Rewards</a>
        <Link href="/premium">Premium</Link>
        <Link href="/rewards">Rewards</Link>
      </aside>

      <div className="rn-shop-main">
        <div className="rn-page-head">
          <div>
            <h1 className="rn-page-title">Shop</h1>
            <p className="rn-page-sub">Weekly drop · {weekKey()} · Flux Coins, no real money</p>
          </div>
          <span className="rn-coin-pill">
            <Coins size={18} /> {formatCount(profile?.coins ?? 0)}
          </span>
        </div>

        {/* Promo banner: daily check-in */}
        <section className="rn-promo-banner" id="rn-daily-rewards">
          <div>
            <b><Flame size={20} /> Daily check-in</b>
            <p>
              {user
                ? `Streak: ${checkIn?.streak ?? 0} days · Next: +${checkIn?.nextReward ?? 10} coins`
                : "Sign in to claim free Flux Coins every day."}
            </p>
          </div>
          <button
            type="button"
            className="rn-btn-primary"
            disabled={busy === "checkin" || Boolean(checkIn?.claimedToday)}
            onClick={() => void onCheckIn()}
          >
            {checkIn?.claimedToday ? "Claimed today" : "Check in"}
          </button>
        </section>

        {/* Plus & boosts + token packs (game tokens) */}
        <section className="rn-shop-section" aria-label="Plus and boosts">
          <h2 className="rn-col-title"><Star size={22} /> Flux Rec+ &amp; boosts</h2>
          {gameShopState === "loading" ? (
            <div className="rn-skel-card" aria-hidden="true">
              <div className="rn-skel-line" style={{ width: "45%" }} />
              <div className="rn-skel-media" />
            </div>
          ) : gameShopState === "unlinked" || !gameShop ? (
            <div className="rn-empty">
              <h3>Sign in with your Flux Rec account</h3>
              <p>Plus, room boosts and token packs use your in-game tokens and sync into the game live.</p>
              <Link href={user ? "/flux-rec" : "/login?next=/shop"}>
                {user ? "Open Flux Rec page" : "Sign in"}
              </Link>
            </div>
          ) : (
            <>
              <p className="rn-note">
                You have {formatCompact(gameShop.tokens)} game tokens.
                {gameShop.hasPlus && gameShop.plusUntil
                  ? ` Flux Rec+ is active until ${new Date(gameShop.plusUntil).toLocaleDateString()}.`
                  : ""}
              </p>
              <div className="rn-shop-grid">
                {gameShop.items.map((item) => {
                  const plusUnavailable = item.id === "plus" && gameShop.plusPrice === null;
                  const alreadyPlus = item.id === "plus" && gameShop.hasPlus;
                  const afford = gameShop.tokens >= item.price;
                  return (
                    <article key={item.id} className="rn-shop-card">
                      <span className="rn-shop-art" aria-hidden="true"><Star size={44} /></span>
                      <span className="rn-shop-card-body">
                        <b>{item.name}</b>
                        <small>{item.description}</small>
                        <span className="rn-shop-row">
                          <b className="rn-price">
                            {plusUnavailable ? "Unavailable" : `${formatCompact(item.price)} tokens`}
                          </b>
                          <button
                            type="button"
                            className="rn-btn-primary rn-btn-small"
                            disabled={buyBusy !== null || plusUnavailable || alreadyPlus || !afford}
                            onClick={() => void buyGameItem(item.id)}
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
                        </span>
                      </span>
                    </article>
                  );
                })}
                {TOKEN_PACKS.map((pack) => {
                  const afford = (profile?.coins ?? 0) >= pack.coins;
                  return (
                    <article key={pack.id} className="rn-shop-card">
                      <span className="rn-shop-art" aria-hidden="true"><Coins size={44} /></span>
                      <span className="rn-shop-card-body">
                        <b>{formatCompact(pack.tokens)} tokens</b>
                        <small>Flux Rec tokens for Plus, boosts and the store. Lands in game instantly.</small>
                        <span className="rn-shop-row">
                          <b className="rn-price">{formatCompact(pack.coins)} Flux Coins</b>
                          <button
                            type="button"
                            className="rn-btn-primary rn-btn-small"
                            disabled={packBusy !== null || !afford}
                            onClick={() => void buyPack(pack.id)}
                          >
                            {packBusy === pack.id ? "Buying…" : afford ? "Buy" : "Not enough coins"}
                          </button>
                        </span>
                      </span>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </section>

        {/* Daily challenges */}
        {user && challenges ? (
          <section className="rn-shop-section" aria-label="Daily challenges">
            <h2 className="rn-col-title"><Trophy size={22} /> Daily challenges</h2>
            <div className="rn-challenge-list">
              {challenges.challenges.map((c) => {
                const progress = challenges.progress[c.id] || 0;
                const done = progress >= c.target;
                const claimed = challenges.claimed.includes(c.id);
                const pct = Math.min(100, Math.round((progress / c.target) * 100));
                return (
                  <div key={c.id} className="rn-challenge">
                    <div className="rn-challenge-head">
                      <span>
                        <b>{c.title}</b>
                        <small>{c.description}</small>
                      </span>
                      <span className="rn-tag-chip">+{c.reward}</span>
                    </div>
                    <div className="rn-progress"><span style={{ width: `${pct}%` }} /></div>
                    <div className="rn-challenge-head">
                      <small>{Math.min(progress, c.target)}/{c.target}</small>
                      <button
                        type="button"
                        className="rn-btn-primary rn-btn-small"
                        disabled={!done || claimed}
                        onClick={() => void claim(c.id)}
                      >
                        {claimed ? "Claimed" : done ? "Claim" : "In progress"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* Catalog */}
        <section className="rn-shop-section" id="rn-my-items" aria-label="Catalog">
          <h2 className="rn-col-title">Catalog</h2>
          <div className="rn-tag-row" aria-label="Filter catalog">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`rn-tag-chip${filter === f ? " is-active" : ""}`}
              >
                {f === "all" ? "All" : f === "group_deco" ? "Group" : f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="rn-shop-grid" aria-label="Loading shop">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="rn-skel-card" aria-hidden="true">
                  <div className="rn-skel-media" />
                  <div className="rn-skel-line" style={{ width: "55%" }} />
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="rn-empty">
              <h3>No items in this category yet</h3>
              <p>Check back on the next weekly drop.</p>
            </div>
          ) : (
            <div className="rn-shop-grid">
              {filtered.map((item) => {
                const isOwned = owned.includes(item.id);
                const isEquipped =
                  equipped.badgeId === item.id ||
                  equipped.frameId === item.id ||
                  equipped.themeId === item.id ||
                  equipped.bannerDecorationId === item.id;
                return (
                  <article key={item.id} className="rn-shop-card">
                    <span className="rn-shop-art">
                      {item.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <SafeImg src={assetUrl(item.imageUrl)} alt={item.name} />
                      ) : (
                        <span className="rn-shop-emoji" aria-hidden="true">{item.previewUrl}</span>
                      )}
                      {isOwned ? (
                        <span className="rn-shop-badge"><Check size={13} /> Owned</span>
                      ) : null}
                      {isEquipped ? <span className="rn-shop-badge is-equipped">Equipped</span> : null}
                    </span>
                    <span className="rn-shop-card-body">
                      <b>{item.name}</b>
                      <small>{item.description}</small>
                      <span className="rn-shop-row">
                        <b className="rn-price"><Coins size={16} /> {item.price}</b>
                        <span className="rn-shop-actions">
                          {!isOwned ? (
                            <>
                              <button
                                type="button"
                                className="rn-btn-secondary rn-btn-small"
                                aria-label={`Gift ${item.name}`}
                                onClick={() => (user ? setGiftItemId(item.id) : requireSignIn())}
                              >
                                <Gift size={16} />
                              </button>
                              <button
                                type="button"
                                className="rn-btn-primary rn-btn-small"
                                disabled={busy === item.id}
                                onClick={() => void buy(item)}
                              >
                                {busy === item.id ? "Buying…" : "Buy"}
                              </button>
                            </>
                          ) : isEquipped ? (
                            <button
                              type="button"
                              className="rn-btn-secondary rn-btn-small"
                              disabled={busy === item.id}
                              onClick={() => void unequip(item)}
                            >
                              Unequip
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="rn-btn-primary rn-btn-small"
                              disabled={busy === item.id}
                              onClick={() => void equip(item)}
                            >
                              Equip
                            </button>
                          )}
                        </span>
                      </span>
                    </span>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <Dialog open={!!giftItemId} onOpenChange={() => setGiftItemId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Gift item</DialogTitle>
          </DialogHeader>
          <Input
            value={giftQuery}
            onChange={(e) => setGiftQuery(e.target.value)}
            placeholder="Search user…"
          />
          <ul className="max-h-60 space-y-1 overflow-y-auto">
            {giftUsers.map((u) => (
              <li key={u.uid}>
                <button
                  type="button"
                  onClick={() => void onGift(u)}
                  className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left hover:bg-muted"
                >
                  <span className="font-medium">{u.displayName}</span>
                  <span className="text-sm text-muted-foreground">@{u.username}</span>
                </button>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}
