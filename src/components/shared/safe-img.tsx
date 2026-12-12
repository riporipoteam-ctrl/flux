"use client";

import { useState, type ImgHTMLAttributes } from "react";

/** Image that never shows a broken-image icon: on error it swaps to the
 *  Flux placeholder (or hides itself when no fallback is given). */
export function SafeImg({
  src,
  alt = "",
  fallbackSrc = "/brand/flux-symbol.png",
  hideOnError = false,
  loading = "lazy",
  ...props
}: ImgHTMLAttributes<HTMLImageElement> & {
  fallbackSrc?: string | null;
  hideOnError?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (!src || (failed && (hideOnError || !fallbackSrc))) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={failed && fallbackSrc ? fallbackSrc : src}
      alt={alt}
      loading={loading}
      decoding="async"
      onError={() => setFailed(true)}
      {...props}
    />
  );
}
