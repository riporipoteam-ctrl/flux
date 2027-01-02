/**
 * In-game photo URL variants.
 *
 * ShareCamera photos are stored at full camera resolution (measured live
 * 2026-12-31: 1920×1080, ~424 KB JPEG) on the img worker. A BARE img URL
 * is NOT the original: the worker defaults sharecamera/room keys to a
 * 512px tile (for in-game room tiles), so every website surface that
 * used the bare URL stretched 512×288 across feed cards and the photo
 * page — the "ugly ~100p" photos. An explicit `?width=` wins over that
 * default, snaps up to the worker's allowed set (128/256/512/1024/
 * 2048/3840), never upscales past the source, and re-encodes large
 * variants at JPEG quality 92. `?width=3840` covers any stored photo,
 * so the worker serves the ORIGINAL bytes untouched.
 *
 * Only img-worker URLs are rewritten; Firebase/other URLs pass through
 * byte-identical so web uploads keep their own sizing.
 */

const IMG_HOST = /(^|\.)img\.[^/]+$/i;

export function isGameImageUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      IMG_HOST.test(parsed.hostname) ||
      parsed.hostname === "img.ripo-ripoteam.workers.dev"
    );
  } catch {
    return false;
  }
}

/** The same photo at an explicit worker width (original when width ≥ source). */
export function photoVariant(url: string, width: number): string {
  if (!isGameImageUrl(url)) return url;
  try {
    const parsed = new URL(url);
    parsed.searchParams.set("width", String(width));
    return parsed.toString();
  } catch {
    return url;
  }
}

/** Original stored bytes (worker serves them untouched at width=3840). */
export function photoFullUrl(url: string): string {
  return photoVariant(url, 3840);
}

/** srcSet over worker widths; empty string for non-game images. */
export function photoSrcSet(url: string, widths: number[]): string {
  if (!isGameImageUrl(url)) return "";
  return widths.map((w) => `${photoVariant(url, w)} ${w}w`).join(", ");
}

/** Grid tiles: crisp on retina without pulling the original per tile. */
export const PHOTO_GRID_SRCSET = [512, 1024];
export const PHOTO_GRID_SIZES = "(max-width: 640px) 50vw, 360px";
/** Feed cards: full column width, retina-aware. */
export const PHOTO_FEED_SRCSET = [512, 1024, 2048];
export const PHOTO_FEED_SIZES = "(max-width: 720px) 100vw, 680px";
/** Photo page / lightbox: up to the stored original, never below source. */
export const PHOTO_DETAIL_SRCSET = [1024, 2048, 3840];
export const PHOTO_DETAIL_SIZES = "(max-width: 900px) 100vw, 860px";
