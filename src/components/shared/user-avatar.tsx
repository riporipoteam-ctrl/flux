"use client";

import { useState } from "react";
import { ImageViewer } from "@/components/shared/image-viewer";
import { cn } from "@/lib/utils";
import type { UserDecorations, UserProfile } from "@/types";
import { frameClassForDecoration } from "@/lib/shop-catalog";
import { assetUrl } from "@/lib/asset-url";
import {
  gameAvatarUrl,
  gameImageFallbackUrl,
  isDefaultGameProfileImage,
} from "@/services/fluxrec-pairing";

/**
 * One avatar renderer for nav, composer, posts, lists and the profile
 * header, so a player looks the same everywhere.
 *
 * Resolution order: the stored avatarUrl (healed to the exact in-game
 * picture for game-linked accounts — see healGameIdentity), retried
 * through the CMO backup image route when the Cloudflare img worker
 * fails or answers its 1x1 placeholder, then initials on Flux blue.
 * The game placeholder values ("DefaultProfileImage.jpg", preset names,
 * already-expanded placeholder URLs) are NOT pictures: the old Radix
 * AvatarImage loaded the 1x1 blank "successfully" and showed an empty
 * circle — the "profile picture bugged" bug. They now fall straight
 * through to initials, as does any broken/1x1 response.
 */
export function UserAvatar({
  user,
  className,
  size = "md",
  ring = false,
  animate = false,
  clickable = true,
  decorations,
}: {
  user?: Pick<UserProfile, "displayName" | "avatarUrl" | "username"> | null;
  className?: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  ring?: boolean;
  animate?: boolean;
  clickable?: boolean;
  decorations?: UserDecorations | null;
}) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState<string[]>([]);
  const sizes = {
    xs: "h-6 w-6 text-[9px]",
    sm: "h-8 w-8 text-xs",
    md: "h-11 w-11 text-sm",
    lg: "h-14 w-14 text-base",
    xl: "h-24 w-24 text-2xl",
  };

  const initials =
    user?.displayName
      ?.trim()
      .split(/\s+/)
      .map((n) => n[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() ||
    user?.username?.slice(0, 2).toUpperCase() ||
    "FX";

  const raw = user?.avatarUrl?.trim() || null;
  // Bare game keys expand; placeholders (blank 1x1) become no picture.
  const primary =
    raw && !isDefaultGameProfileImage(raw)
      ? raw.startsWith("/") || /^(data:|blob:)/i.test(raw)
        ? assetUrl(raw)
        : gameAvatarUrl(raw)
      : null;
  const fallback = primary ? gameImageFallbackUrl(primary) : null;
  const src =
    primary && !failed.includes(primary)
      ? primary
      : fallback && fallback !== primary && !failed.includes(fallback)
        ? fallback
        : null;

  const frameClass = frameClassForDecoration(decorations?.frameId);

  return (
    <>
      <span
        role={clickable && src ? "button" : undefined}
        aria-label={user?.displayName || user?.username || "User"}
        className={cn(
          "relative inline-flex shrink-0 overflow-hidden rounded-full outline-none",
          sizes[size],
          ring && "avatar-ring",
          "shadow-sm",
          clickable && src && "cursor-zoom-in",
          animate && "transition hover:scale-105",
          frameClass,
          className
        )}
        onClick={(e) => {
          if (!clickable || !src) return;
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt={user?.displayName || "User"}
            loading="lazy"
            decoding="async"
            className="aspect-square h-full w-full object-cover"
            onError={() =>
              setFailed((prev) => (prev.includes(src) ? prev : [...prev, src]))
            }
            onLoad={(e) => {
              // 1x1 = missing-object placeholder, not a picture.
              if (e.currentTarget.naturalWidth <= 2)
                setFailed((prev) =>
                  prev.includes(src) ? prev : [...prev, src]
                );
            }}
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-full w-full items-center justify-center rounded-full font-bold text-white"
            style={{ background: "var(--rn-accent, #1d9bf0)" }}
          >
            {initials}
          </span>
        )}
      </span>
      <ImageViewer
        open={open}
        src={src}
        alt={user?.displayName || "Avatar"}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
