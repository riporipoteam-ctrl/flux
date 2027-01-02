// Lane N gallery image guard: threshold unit tests (no explicit material —
// synthetic probability vectors only) + wiring checks.
// Run: node --test tests/image-guard.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evaluateImagePredictions } from "../src/lib/image-guard-core.mjs";

const pred = (Drawing, Hentai, Neutral, Porn, Sexy) => [
  { className: "Drawing", probability: Drawing },
  { className: "Hentai", probability: Hentai },
  { className: "Neutral", probability: Neutral },
  { className: "Porn", probability: Porn },
  { className: "Sexy", probability: Sexy },
];

test("normal selfie / screenshot (Neutral dominant) passes", () => {
  assert.equal(evaluateImagePredictions(pred(0.02, 0.01, 0.92, 0.01, 0.04)).allowed, true);
});
test("art / anime drawing passes", () => {
  assert.equal(evaluateImagePredictions(pred(0.94, 0.03, 0.02, 0.0, 0.01)).allowed, true);
});
test("moderate Sexy (ordinary selfie) passes below 0.85", () => {
  assert.equal(evaluateImagePredictions(pred(0.01, 0.02, 0.3, 0.02, 0.65)).allowed, true);
});
test("high Porn rejects", () => {
  const v = evaluateImagePredictions(pred(0.0, 0.05, 0.05, 0.85, 0.05));
  assert.equal(v.allowed, false); assert.equal(v.reason, "porn");
});
test("high Hentai rejects", () => {
  const v = evaluateImagePredictions(pred(0.05, 0.8, 0.02, 0.03, 0.1));
  assert.equal(v.allowed, false); assert.equal(v.reason, "hentai");
});
test("very high Sexy rejects", () => {
  const v = evaluateImagePredictions(pred(0.0, 0.02, 0.05, 0.03, 0.9));
  assert.equal(v.allowed, false); assert.equal(v.reason, "sexy");
});
test("split explicit classes reject via combined rule", () => {
  assert.equal(evaluateImagePredictions(pred(0.02, 0.4, 0.03, 0.4, 0.15)).allowed, false);
});
test("empty/garbage predictions do not crash", () => {
  assert.equal(evaluateImagePredictions([]).allowed, true);
  assert.equal(evaluateImagePredictions(undefined).allowed, true);
});

test("guard is wired into every gallery upload path, not stories/chat", () => {
  const media = readFileSync(new URL("../src/services/media.ts", import.meta.url), "utf8");
  assert.match(media, /uploadAvatar[\s\S]*?assertGalleryImageAllowed\(file, "profile"\)/);
  assert.match(media, /uploadBanner[\s\S]*?assertGalleryImageAllowed\(file, "profile"\)/);
  assert.match(media, /assertGalleryImageAllowed\(original, "post"\)/);
  assert.match(media, /uploadClubImage[\s\S]*?assertGalleryImageAllowed\(file, "club"\)/);
  // Communities became Clubs: the club image upload lives in club-ui.
  const clubs = readFileSync(new URL("../src/components/clubs/club-ui.tsx", import.meta.url), "utf8");
  assert.match(clubs, /uploadClubImage/);
  assert.doesNotMatch(clubs, /\buploadImage\(/);
  const stories = readFileSync(new URL("../src/services/stories.ts", import.meta.url), "utf8");
  assert.doesNotMatch(stories, /image-guard/);
});
