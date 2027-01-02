// Pure decision logic for the Flux gallery image guard (Lane N).
// Kept dependency-free so threshold unit tests run in plain Node.
//
// Route: nsfwjs (MIT) + TensorFlow.js, MobileNetV2 model bundled with the
// site and lazy-loaded on the user's device only when a gallery image is
// uploaded. The image itself is never sent to a third party for checking;
// classification happens locally before the normal Firebase upload starts.
//
// Thresholds are tuned conservative against false positives: normal
// selfies, art, anime/drawings and game screenshots must pass. The model
// leans explicit, so only high-confidence sexual classes reject.
//   Porn  >= 0.60  reject
//   Hentai>= 0.60  reject
//   Sexy  >= 0.85  reject (below this, ordinary selfies pass)
//   Porn+Hentai >= 0.75, or (Porn+Hentai+Sexy >= 0.90 and Porn+Hentai >= 0.40)
// Drawing / Neutral never reject on their own.
export const IMAGE_GUARD_THRESHOLDS = Object.freeze({
  porn: 0.6,
  hentai: 0.6,
  sexy: 0.85,
  pornPlusHentai: 0.75,
  explicitTotal: 0.9,
  explicitTotalMinPornHentai: 0.4,
});

export const IMAGE_GUARD_REJECT_MESSAGE =
  "This image can't be uploaded. Flux doesn't allow nudity or sexual content in post, profile or club images. Choose a different image.";
export const IMAGE_GUARD_UNAVAILABLE_MESSAGE =
  "We couldn't check this image on your device, so it wasn't uploaded. Check your connection and try again.";

/**
 * @param {Array<{className:string, probability:number}>} predictions
 * @returns {{allowed:boolean, scores:Record<string,number>, reason:string|null}}
 */
export function evaluateImagePredictions(predictions) {
  const scores = { Drawing: 0, Hentai: 0, Neutral: 0, Porn: 0, Sexy: 0 };
  for (const p of predictions || []) {
    if (p && p.className in scores && Number.isFinite(p.probability)) {
      scores[p.className] = Math.min(1, Math.max(0, p.probability));
    }
  }
  const t = IMAGE_GUARD_THRESHOLDS;
  const pornHentai = scores.Porn + scores.Hentai;
  const explicitTotal = pornHentai + scores.Sexy;
  let reason = null;
  if (scores.Porn >= t.porn) reason = "porn";
  else if (scores.Hentai >= t.hentai) reason = "hentai";
  else if (scores.Sexy >= t.sexy) reason = "sexy";
  else if (pornHentai >= t.pornPlusHentai) reason = "porn+hentai";
  else if (explicitTotal >= t.explicitTotal && pornHentai >= t.explicitTotalMinPornHentai)
    reason = "explicit-total";
  return { allowed: reason === null, scores, reason };
}
