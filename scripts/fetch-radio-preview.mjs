/* Prebuild: fetch the 3 preview stations from the rrflux GitHub release,
   cut 10-minute previews into public/radio-preview/ so GitHub Pages serves
   them same-origin with Content-Type audio/mpeg.
   Why: GitHub release assets are served as application/octet-stream with
   Content-Disposition: attachment, which Safari/iOS refuses to play in an
   <audio> element. Same-origin audio/mpeg plays everywhere.
   Fail-soft: if anything goes wrong the build still succeeds and the page
   falls back to the release URL at runtime. */
import { existsSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";

const FILES = ["42-flux-fm.mp3", "43-neon-fm.mp3", "45-lobby-classics.mp3"];
const OUT = join(process.cwd(), "public", "radio-preview");
const BASE = "https://github.com/riporipoteam-ctrl/rrflux/releases/download/radio-update50";

mkdirSync(OUT, { recursive: true });

for (const file of FILES) {
  const dest = join(OUT, file);
  if (existsSync(dest)) { console.log(`[radio-preview] ${file} already present`); continue; }
  const tmp = join(OUT, `.tmp-${file}`);
  try {
    const res = await fetch(`${BASE}/${file}`, { redirect: "follow" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    // Stations are 96 kbps CBR = 12,000 bytes/sec, so the first
    // 7,200,000 bytes are exactly the 10-minute preview. Byte-slicing
    // CBR MP3 needs no ffmpeg (not present on the CI runner) and
    // browsers play the truncated stream with ~600s duration.
    writeFileSync(dest, buf.subarray(0, 600 * 12000));
    console.log(`[radio-preview] ${file} ready`);
  } catch (err) {
    console.warn(`[radio-preview] ${file} failed (${err.message}); page will use release URL fallback`);
  } finally {
    rmSync(tmp, { force: true });
  }
}
