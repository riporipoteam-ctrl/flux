"use client";

import { useState } from "react";
import {
  gameAvatarUrl,
  gameImageFallbackUrl,
} from "@/services/fluxrec-pairing";

const AVATAR_COLORS = [
  "#0284c7", "#7c3aed", "#db2777", "#ea580c", "#059669",
  "#d97706", "#4f46e5", "#0d9488", "#dc2626", "#65a30d",
];

/**
 * A Flux Rec player's exact in-game profile picture — the avatar render
 * ("profile/…") or camera picture ("sharecamera/…") stored on the game
 * account — for every admin surface (new accounts, player detail,
 * friends, game-admin search/targets).
 *
 * Accounts that never set a picture carry the game's placeholder
 * ("DefaultProfileImage.jpg" / "recblue"-style presets, a 1x1 blank on
 * the img worker): gameAvatarUrl resolves those to null and this shows
 * initials instead of a blank circle. A real picture that fails to load
 * (Cloudflare img worker capped) retries once through the CMO backup
 * server's /img/<key> route before falling back to initials, and a 1x1
 * response (missing object placeholder) is treated as a failure too.
 */
export function GameAvatar({
  profileImage,
  name,
  size = 44,
}: {
  profileImage?: string | null;
  name: string;
  size?: number;
}) {
  const primary = gameAvatarUrl(profileImage);
  const fallback = gameImageFallbackUrl(profileImage);
  const [failed, setFailed] = useState<string[]>([]);
  const src =
    primary && !failed.includes(primary)
      ? primary
      : fallback && fallback !== primary && !failed.includes(fallback)
        ? fallback
        : null;
  if (src) {
    const fail = () =>
      setFailed((prev) => (prev.includes(src) ? prev : [...prev, src]));
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={name}
        width={size}
        height={size}
        loading="lazy"
        onError={fail}
        onLoad={(e) => {
          if (e.currentTarget.naturalWidth <= 2) fail();
        }}
        className="shrink-0 rounded-full bg-muted object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  const clean = (name || "?").trim();
  const initials =
    clean
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w.slice(0, 1))
      .join("")
      .toUpperCase() || "?";
  let hash = 0;
  for (const ch of clean.toLowerCase())
    hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span
      aria-label={name}
      className="grid shrink-0 place-items-center rounded-full font-black text-white"
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, size * 0.36),
        backgroundColor: AVATAR_COLORS[hash % AVATAR_COLORS.length],
      }}
    >
      {initials}
    </span>
  );
}
