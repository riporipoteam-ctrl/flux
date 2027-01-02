/**
 * Flux gallery image guard (Lane N) — AI security check for gallery uploads
 * ONLY: post images, profile picture/banner, club (group) image/banner.
 * In-game photos, private messages, stories and stickers are NOT routed
 * through here.
 *
 * Route (free, no card, no third-party image sending): nsfwjs 4.4.0 (MIT)
 * + TensorFlow.js MobileNetV2, bundled with the site and lazy-loaded on the
 * user's device the first time a gallery image is uploaded. Classification
 * runs locally; the image is never sent anywhere for checking. Only the
 * MobileNetV2 model definition is imported (nsfwjs/core), so the lazy chunk
 * carries one ~2.6 MB model instead of all three.
 *
 * Thresholds + reject message: see image-guard-core.mjs (conservative:
 * Porn/Hentai >= 0.60, Sexy >= 0.85; normal selfies/art/screenshots pass).
 * Text harassment/rule-breaking in captions stays with lib/automod.ts,
 * which already gates post text; this guard covers nudity/sexual content
 * in the image itself. It cannot read text baked into an image — the
 * report path remains for that.
 *
 * Fail-safe (chosen): FAIL CLOSED. If the checker cannot load, decode or
 * classify within the timeout, the upload is held (not posted) with a plain
 * retry message. A public gallery surface must never silently accept an
 * unchecked image because the model chunk failed. The model promise is
 * reset after a failure so the next attempt retries the load.
 *
 * Honest limit: this is a client-side gate. A modified client could skip
 * it, so it is a safety net for normal uploads, not server enforcement.
 */
import {
  evaluateImagePredictions,
  IMAGE_GUARD_REJECT_MESSAGE,
  IMAGE_GUARD_UNAVAILABLE_MESSAGE,
} from "./image-guard-core.mjs";

export type GallerySurface = "post" | "profile" | "club";

type Classifier = {
  classify: (
    img: HTMLCanvasElement,
    topk?: number,
  ) => Promise<Array<{ className: string; probability: number }>>;
};

let modelPromise: Promise<Classifier> | null = null;

async function loadModel(): Promise<Classifier> {
  if (!modelPromise) {
    modelPromise = (async () => {
      const [{ load }, { MobileNetV2Model }] = await Promise.all([
        import("nsfwjs/core"),
        import("nsfwjs/models/mobilenet_v2"),
      ]);
      return (await load("MobileNetV2", {
        modelDefinitions: [MobileNetV2Model],
      })) as Classifier;
    })().catch((error) => {
      modelPromise = null; // next upload retries the load
      throw error;
    });
  }
  return modelPromise;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(
      () => reject(new Error("image guard timeout")),
      ms,
    );
    promise.then(
      (value) => { globalThis.clearTimeout(timer); resolve(value); },
      (error) => { globalThis.clearTimeout(timer); reject(error); },
    );
  });
}

/** Decode locally and downscale; never leaves the device. */
async function fileToCanvas(file: File): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  try {
    const max = 512;
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas unavailable");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

/**
 * Check one gallery image before upload. Throws a plain user-facing message
 * when the image is rejected or the checker is unavailable (fail closed).
 * Non-image files are ignored here (video handling stays with the caller).
 */
export async function assertGalleryImageAllowed(
  file: File,
  _surface: GallerySurface,
): Promise<void> {
  if (!file.type.startsWith("image/")) return;
  let predictions: Array<{ className: string; probability: number }>;
  try {
    const [model, canvas] = await withTimeout(
      Promise.all([loadModel(), fileToCanvas(file)]),
      30_000,
    );
    predictions = await withTimeout(model.classify(canvas, 5), 15_000);
  } catch {
    throw new Error(IMAGE_GUARD_UNAVAILABLE_MESSAGE);
  }
  const verdict = evaluateImagePredictions(predictions);
  if (!verdict.allowed) throw new Error(IMAGE_GUARD_REJECT_MESSAGE);
}
