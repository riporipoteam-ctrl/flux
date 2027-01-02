"use client";

import { useState, type ImgHTMLAttributes, type SyntheticEvent } from "react";
import { assetUrl } from "@/lib/asset-url";
import { gameImageFallbackUrl } from "@/services/fluxrec-pairing";

/**
 * Image that never shows a broken-image icon.
 *
 * Failure chain, per src (state resets whenever src changes, so a card
 * recycled for a new room/photo retries instead of staying blank):
 *   1. the src itself (local paths assetUrl-prefixed for subpath hosts)
 *   2. CMO /img mirror for game-backend images (img worker capped/down)
 *   3. fallbackSrc (assetUrl-prefixed; default Flux symbol)
 *   4. hide (hideOnError or no fallback left) — never a broken icon
 * A caller-supplied onError is chained, never overridden.
 */
export function SafeImg({
  src,
  alt = "",
  fallbackSrc = "/brand/flux-symbol.png",
  hideOnError = false,
  loading = "lazy",
  onError,
  ...props
}: ImgHTMLAttributes<HTMLImageElement> & {
  fallbackSrc?: string | null;
  hideOnError?: boolean;
}) {
  const [stage, setStage] = useState<{ src: string; step: number }>({
    src: "",
    step: 0,
  });
  const key = typeof src === "string" ? src : "";
  const step = stage.src === key ? stage.step : 0;

  if (!key) return null;

  // CMO mirror only for game-backend images, never for local public assets.
  const cmo = key.startsWith("/") ? null : gameImageFallbackUrl(key);
  const chain: string[] = [assetUrl(key)];
  if (cmo && cmo !== chain[0]) chain.push(cmo);
  if (!hideOnError && fallbackSrc) {
    const fb = assetUrl(fallbackSrc);
    if (!chain.includes(fb)) chain.push(fb);
  }
  if (step >= chain.length) return null;

  const handleError = (event: SyntheticEvent<HTMLImageElement>) => {
    setStage({ src: key, step: step + 1 });
    onError?.(event);
  };

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={chain[step]}
      alt={alt}
      loading={loading}
      decoding="async"
      {...props}
      onError={handleError}
    />
  );
}
