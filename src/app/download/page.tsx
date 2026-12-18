"use client";

/* Download page ONLY — Rockstar-style layout in Flux colours.
   Downloads locked until launch day 20.12.2026, with live
   countdown + 10-minute radio preview.
   Styles: src/styles/flux-download-rockstar.css (.flux-dl-* only,
   so posts/social pages are not restyled by this page). */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PLATFORM_DOWNLOADS, WINDOWS_DOWNLOAD, resolveLatestWindowsDownload } from "@/components/landing/platform-downloads";

const UNLOCK_AT = Date.parse("2026-12-20T12:00:00+01:00");
const PREVIEW_SECONDS = 10 * 60;

const NOTES: Record<string, string> = {
  windows: "Install once — the launcher keeps the game updated automatically.",
  android: "Beta. Install the Flux Rec app and tap Play once: it downloads and installs the game (1.4 GB), connects to Flux Rec servers, and launches. Allow the install and connection prompts on first run.",
  ios: "Beta. Flux Rec iOS IPA for Sideloadly. Sign it with your Apple ID; free signing needs a refresh every 7 days.",
  quest: "Beta, untested on headset. Developer Mode on: copy the OBB to Headset/Android/obb/com.AgainstGravity.RecRoom/, install the APK with SideQuest, then launch from Library > Unknown Sources.",
};
const BADGES: Record<string, string> = { windows: "RECOMMENDED", android: "BETA", ios: "BETA", quest: "BETA" };

const STATIONS = [
  ["42 · FLUX FM", "42-flux-fm.mp3", "Pop anthems"],
  ["43 · NEON FM", "43-neon-fm.mp3", "80s neon"],
  ["44 · F-ROCK", "44-f-rock.mp3", "Rock"],
  ["45 · LOBBY CLASSICS", "45-lobby-classics.mp3", "Funk · disco · hip-hop"],
  ["46 · VELVET FM", "46-velvet-fm.mp3", "Chill R&B · soul"],
  ["47 · STROBE FM", "47-strobe-fm.mp3", "EDM"],
  ["48 · PERREO FM", "48-perreo-fm.mp3", "Spanish · Latin"],
  ["49 · RIMO CTRL FM", "49-rimo-ctrl-fm.mp3", "Copycat comedy"],
  ["50 · THE NORTH POLE FM", "50-north-pole-fm.mp3", "Christmas · Santa DJ"],
] as const;
const stationUrl = (file: string) =>
  `https://github.com/riporipoteam-ctrl/rrflux/releases/download/radio-update50/${file}`;

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}
const pad = (n: number) => String(Math.max(0, n)).padStart(2, "0");

export default function Page() {
  const [windowsHref, setWindowsHref] = useState(WINDOWS_DOWNLOAD);
  const now = useNow();
  const locked = now < UNLOCK_AT;
  const left = Math.max(0, Math.floor((UNLOCK_AT - now) / 1000));
  const days = Math.floor(left / 86400);
  const hh = Math.floor((left % 86400) / 3600);
  const mm = Math.floor((left % 3600) / 60);
  const ss = left % 60;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [station, setStation] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [previewLeft, setPreviewLeft] = useState(PREVIEW_SECONDS);
  const [previewDone, setPreviewDone] = useState(false);

  useEffect(() => { let c=false; resolveLatestWindowsDownload().then(r=>{if(!c) setWindowsHref(r.url)}); return ()=>{c=true}; }, []);

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      setPreviewLeft((v) => {
        if (v <= 1) {
          audioRef.current?.pause();
          setPlaying(false);
          setPreviewDone(true);
          return 0;
        }
        return v - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [playing]);

  const togglePreview = async (index = station) => {
    const audio = audioRef.current;
    if (!audio || previewDone) return;
    if (playing && index === station) {
      audio.pause();
      setPlaying(false);
      return;
    }
    setStation(index);
    audio.src = stationUrl(STATIONS[index][1]);
    try {
      await audio.play();
      setPlaying(true);
    } catch {
      setPlaying(false);
    }
  };

  return (
    <main className="flux-dl">
      <div className="flux-dl-wrap">
        <div className="flux-dl-top">
          <Link className="flux-dl-brand" href="/">flux<small>REC</small></Link>
          <Link className="flux-dl-home" href="/">Flux home</Link>
        </div>

        <p className="flux-dl-kicker">Flux Rec · Launch 20.12.2026</p>
        <h1>Download Flux Rec</h1>
        <p className="flux-dl-sub">
          {locked
            ? "Downloads are locked until launch — 20 December 2026. No sign-in needed when they open. Windows is the supported route; Android, iOS and Quest are beta."
            : "Downloads are open. Pick your platform — no sign-in needed. Windows is the supported launch route; Android, iOS and Quest are beta."}
        </p>

        <section className="flux-dl-count" aria-label="Launch countdown">
          <div>
            <strong>{locked ? "Downloads unlock in" : "Downloads are open"}</strong>
            <span>20.12.2026</span>
          </div>
          <div className="flux-dl-clock" role="timer" aria-live="off">
            <span><b>{pad(days)}</b><small>days</small></span>
            <span><b>{pad(hh)}</b><small>hrs</small></span>
            <span><b>{pad(mm)}</b><small>min</small></span>
            <span><b>{pad(ss)}</b><small>sec</small></span>
          </div>
        </section>

        <section className="flux-dl-radio" aria-label="Flux Rec radio preview">
          <div className="flux-dl-radio-head">
            <div>
              <h2>Flux Radio</h2>
              <p>10-minute preview of stations 42–50 before launch.</p>
            </div>
            <div className="flux-dl-preview-time" role="timer">
              {previewDone ? "Preview ended" : `${pad(Math.floor(previewLeft / 60))}:${pad(previewLeft % 60)} left`}
            </div>
          </div>
          <div className={`flux-dl-dial${playing ? " is-playing" : ""}`} aria-hidden="true">
            {Array.from({ length: 36 }).map((_, i) => (
              <i key={i} style={{ height: `${22 + ((i * 37) % 78)}%` }} />
            ))}
          </div>
          <div className="flux-dl-stations">
            {STATIONS.map(([label, , genre], i) => (
              <button
                key={label}
                type="button"
                disabled={previewDone}
                aria-pressed={playing && station === i}
                className={station === i ? "is-active" : ""}
                onClick={() => void togglePreview(i)}
              >
                {label}
                <small>{genre}</small>
                <span className="flux-dl-preview-pill">
                  {playing && station === i ? "❚❚ Pause" : "▶ Preview Station"}
                </span>
              </button>
            ))}
          </div>
          <audio ref={audioRef} preload="none" onPause={() => setPlaying(false)} onPlay={() => setPlaying(true)} />
        </section>

        <div className="flux-dl-grid">
          {PLATFORM_DOWNLOADS.map((p) => (
            <section
              key={p.id}
              aria-label={`Download Flux Rec for ${p.label}`}
              className={`flux-dl-card${p.id === "windows" ? " is-main" : ""}`}
            >
              <div className="flux-dl-icon" aria-hidden="true">{p.label[0]}</div>
              <h2>{p.label}</h2>
              <p className="flux-dl-detail">{p.detail}</p>
              <span className="flux-dl-badge">{locked ? "LOCKED" : BADGES[p.id]}</span>
              <p className="flux-dl-note">{NOTES[p.id]}</p>
              {locked ? (
                <span className="flux-dl-btn is-locked" aria-disabled="true">
                  🔒 Opens 20 Dec
                </span>
              ) : (
                <a className="flux-dl-btn" href={p.id === "windows" ? windowsHref : p.href}>
                  Download for {p.label}
                </a>
              )}
            </section>
          ))}
        </div>

        <section className="flux-dl-warn" aria-label="Windows SmartScreen help">
          <h2>Windows SmartScreen?</h2>
          <p>
            The launcher is unsigned, so Windows may warn. Only continue if
            you downloaded it from flux.sitey.my — choose More info, then Run
            anyway. Never disable Windows Security.
          </p>
        </section>

        <p className="flux-dl-foot">
          <Link href="/help/">Help</Link> ·{" "}
          <Link href="/support/">Support</Link> ·{" "}
          <Link href="/conduct/">Code of Conduct</Link> ·{" "}
          <Link href="/">Flux home</Link>
        </p>
      </div>
    </main>
  );
}
