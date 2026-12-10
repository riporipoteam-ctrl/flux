"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Camera, Coins, Crown, Rocket, Target, Wallet } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { buyItem, getMe, getShop, FluxRecApiError, type ShopItem } from "@/services/fluxrec-account";
import { GameLinkForm, useLinkedGame } from "@/components/fluxrec/game-link";

export function TokenShop() {
  const { user } = useAuth();
  const { session, linked } = useLinkedGame();
  const [items, setItems] = useState<ShopItem[]>([]);
  const [saturday, setSaturday] = useState(false);
  const [tokens, setTokens] = useState<number | null>(null);
  const [boosts, setBoosts] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buying, setBuying] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const shop = await getShop();
      setItems(shop.items || []);
      setSaturday(Boolean(shop.saturdayDeal));
    } catch (e) {
      setError(e instanceof FluxRecApiError ? e.message : "The shop is offline right now.");
    }
    if (linked) {
      try {
        const me = await getMe();
        setTokens(me.wallet.tokens);
        setBoosts(me.boosts.count);
      } catch {
        /* balance stays unknown */
      }
    }
  }, [linked]);

  useEffect(() => {
    void load();
  }, [load, session?.account.accountId]);

  const buy = async (item: ShopItem) => {
    if (!linked) return;
    setBuying(item.sku);
    try {
      const r = await buyItem(item.sku);
      setTokens(r.wallet.tokens);
      setBoosts(r.boosts.count);
      if (item.kind === "plus") setItems((list) => list.map((i) => (i.sku === item.sku ? { ...i, owned: r.plus.active } : i)));
      toast.success("Sent to your game instantly");
    } catch (e) {
      toast.error(e instanceof FluxRecApiError ? e.message : "Purchase failed. Try again.");
    } finally {
      setBuying(null);
    }
  };

  const plus = items.filter((i) => i.kind === "plus");
  const packs = items.filter((i) => i.kind === "boost");

  const card = (item: ShopItem) => {
    const deal = item.priceTokens < item.regularPriceTokens;
    const cantAfford = tokens !== null && tokens < item.priceTokens;
    return (
      <div key={item.sku} className={`fluxrec-card${item.kind === "plus" ? " is-plus" : ""}`}>
        {item.badge ? <span className="fluxrec-badge">{item.badge}</span> : null}
        <div className="flex items-center gap-2 font-black text-[17px]">
          {item.kind === "plus" ? <Crown className="h-5 w-5 text-[var(--fluxrec-blue)]" /> : <Rocket className="h-5 w-5 text-[var(--fluxrec-blue)]" />}
          {item.name}
        </div>
        <p className="fluxrec-muted">{item.description}</p>
        <div className="fluxrec-price">
          {item.priceTokens.toLocaleString()} tokens{deal ? <s>{item.regularPriceTokens.toLocaleString()}</s> : null}
        </div>
        <button
          type="button"
          className="fluxrec-btn"
          disabled={!linked || buying !== null || Boolean(item.owned) || cantAfford}
          onClick={() => void buy(item)}
        >
          {item.owned ? "Active" : buying === item.sku ? "Buying…" : cantAfford ? "Not enough tokens" : "Buy"}
        </button>
      </div>
    );
  };

  return (
    <div>
      <section className="fluxrec-hero">
        <p className="fluxrec-eyebrow">Flux Rec shop</p>
        <h1 className="flex items-center gap-2"><Wallet className="h-8 w-8" /> {linked ? (tokens === null ? "…" : tokens.toLocaleString()) : "—"} Flux Tokens</h1>
        <p>
          {linked
            ? `Signed in as @${session?.account.username}${boosts !== null ? ` · ${boosts} Room Boosts` : ""}. Everything you buy is sent to your game instantly.`
            : "Log in with your Flux Rec account to see your balance and buy."}
        </p>
      </section>

      {!linked ? (
        <div className="fluxrec-card mx-4 mb-4">
          <p className="font-bold">{user ? "Link your Flux Rec account to buy" : "Sign in to buy"}</p>
          {user ? <GameLinkForm compact /> : <Link href="/login?next=/shop" className="fluxrec-btn text-center">Log in</Link>}
        </div>
      ) : null}

      {error ? (
        <div className="fluxrec-card mx-4 mb-4">
          <p>{error}</p>
          <button type="button" className="fluxrec-btn is-ghost" onClick={() => void load()}>Retry</button>
        </div>
      ) : null}

      {plus.length ? (
        <>
          <h2 className="fluxrec-section-title">Flux Rec Plus {saturday ? <span className="fluxrec-badge ml-2">Saturday deal</span> : null}</h2>
          <div className="fluxrec-grid">{plus.map(card)}</div>
        </>
      ) : null}
      {packs.length ? (
        <>
          <h2 className="fluxrec-section-title">Room Boosts</h2>
          <div className="fluxrec-grid">{packs.map(card)}</div>
        </>
      ) : null}

      <h2 className="fluxrec-section-title">Get tokens</h2>
      <div className="fluxrec-grid">
        <div className="fluxrec-card">
          <div className="flex items-center gap-2 font-black"><Camera className="h-5 w-5 text-[var(--fluxrec-blue)]" /> Post pictures</div>
          <p className="fluxrec-muted">Every Flux post with a picture earns 25 Flux Tokens (up to 10 a day). Sharing your Flux Rec photos counts too.</p>
        </div>
        <div className="fluxrec-card">
          <div className="flex items-center gap-2 font-black"><Target className="h-5 w-5 text-[var(--fluxrec-blue)]" /> Daily challenges</div>
          <p className="fluxrec-muted">Six new challenges every day, in game and on Flux.</p>
          <Link href="/rewards" className="fluxrec-btn is-ghost text-center">See challenges</Link>
        </div>
        <div className="fluxrec-card is-disabled" aria-disabled="true">
          <div className="flex items-center gap-2 font-black"><Coins className="h-5 w-5" /> Buy tokens with money</div>
          <p className="fluxrec-muted">Coming later.</p>
          <button type="button" className="fluxrec-btn" disabled>Coming later</button>
        </div>
      </div>
    </div>
  );
}
