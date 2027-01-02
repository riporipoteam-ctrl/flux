"use client";

import { useState, type ImgHTMLAttributes, type SyntheticEvent } from "react";
import { assetUrl } from "@/lib/asset-url";
import { gameImageFallbackUrl } from "@/services/fluxrec-pairing";

/**
 * Image that never shows a broken-image icon (lane D chain, reused).
 *
 * Failure chain, per src (state resets whenever src changes, so a card
 * recycled for a new room/photo retries instead of staying blank):
 *   1. the src itself (local paths assetUrl-prefixed for subpath hosts)
 *   2. CMO /img mirror for game-backend images (img worker capped/down)
 *   3. fallbackSrc (assetUrl-prefixed; default Flux symbol), or an
 *      honest labelled placeholder when `errorLabel` is given (photos:
 *      a logo pretending to be the photo is worse than saying so)
 *   4. hide (hideOnError or no fallback left) — never a broken icon
 * A caller-supplied onError is chained, never overridden. srcSet/sizes
 * only ride the first step: the CMO mirror has no width variants, so a
 * srcSet there would re-request the failed worker URLs.
 */
export function SafeImg({
  src,
  alt = "",
  fallbackSrc = "/brand/flux-symbol.png",
  hideOnError = false,
  errorLabel,
  loading = "lazy",
  onError,
  onLoad,
  className,
  srcSet,
  sizes,
  ...props
}: ImgHTMLAttributes<HTMLImageElement> & {
  fallbackSrc?: string | null;
  hideOnError?: boolean;
  errorLabel?: string;
}) {
  const [stage, setStage] = useState<{ src: string; step: number }>({
    src: "",
    step: 0,
  });
  const [loadedSrc, setLoadedSrc] = useState("");
  const key = typeof src === "string" ? src : "";
  const step = stage.src === key ? stage.step : 0;

  if (!key) return null;

  // CMO mirror only for game-backend images, never for local public assets.
  const cmo = key.startsWith("/") ? null : gameImageFallbackUrl(key);
  const chain: string[] = [assetUrl(key)];
  if (cmo && cmo !== chain[0]) chain.push(cmo);
  if (!hideOnError && !errorLabel && fallbackSrc) {
    const fb = assetUrl(fallbackSrc);
    if (!chain.includes(fb)) chain.push(fb);
  }
  if (step >= chain.length) {
    if (errorLabel && !hideOnError) {
      return (
        <span
          className={`rn-img-error${className ? ` ${className}` : ""}`}
          role="img"
          aria-label={alt || errorLabel}
        >
          {errorLabel}
        </span>
      );
    }
    return null;
  }

  const current = chain[step];
  const handleError = (event: SyntheticEvent<HTMLImageElement>) => {
    setStage({ src: key, step: step + 1 });
    onError?.(event);
  };
  const handleLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    setLoadedSrc(current);
    onLoad?.(event);
  };

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={(el) => {
        // Cached images can finish before React attaches onLoad.
        if (el?.complete && el.naturalWidth > 0 && loadedSrc !== current)
          setLoadedSrc(current);
      }}
      src={current}
      srcSet={step === 0 ? srcSet : undefined}
      sizes={step === 0 ? sizes : undefined}
      alt={alt}
      loading={loading}
      decoding="async"
      className={`rn-img-fade${loadedSrc === current ? " is-loaded" : ""}${
        className ? ` ${className}` : ""
      }`}
      {...props}
      onError={handleError}
      onLoad={handleLoad}
    />
  );
}
