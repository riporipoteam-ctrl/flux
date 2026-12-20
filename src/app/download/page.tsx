"use client";

/* Download page ONLY — Rockstar VI-style layout in Flux colours.
   Locked until launch 20.12.2026, live countdown, 10-minute radio
   preview (3 stations) with draggable popup player.
   Styles: src/styles/flux-download-rockstar.css (.flux-dl-* only,
   posts/social pages are not restyled by this page).
   Audio: same-origin /radio-preview/*.mp3 (built by
   scripts/fetch-radio-preview.mjs, served audio/mpeg — GitHub release
   assets are application/octet-stream + attachment, which Safari/iOS
   refuses in <audio>). Release URL is the runtime fallback. */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PLATFORM_DOWNLOADS, WINDOWS_DOWNLOAD, ITCH_DOWNLOAD, LAUNCH_UNLOCK_AT, resolveLatestWindowsDownload } from "@/components/landing/platform-downloads";
import { FLUX_FM_ART, NEON_FM_ART, LOBBY_CLASSICS_ART, FLUX_REC_LOGO } from "./radio-art";

const UNLOCK_AT = LAUNCH_UNLOCK_AT;
const PREVIEW_SECONDS = 10 * 60;
const FADE_SECONDS = 8; /* volume fades to silence over the last 8s */
const FADE_IN_SECONDS = 0.8;

const NOTES: Record<string, string> = {
  windows: "Install once — the launcher keeps the game updated automatically.",
  ios: "Beta. Flux Rec iOS IPA for Sideloadly. Sign it with your Apple ID; free signing needs a refresh every 7 days.",
  quest: "Beta, untested on headset. Developer Mode on: copy the OBB to Headset/Android/obb/com.AgainstGravity.RecRoom/, install the APK with SideQuest, then launch from Library > Unknown Sources.",
};
const BADGES: Record<string, string> = { windows: "RECOMMENDED", ios: "BETA", quest: "BETA" };

const STATIONS = [
  { track: "42", name: "FLUX FM", file: "42-flux-fm.mp3", art: FLUX_FM_ART, genre: "Pop anthems", cls: "is-flux", desc: "The sound of Flux Rec. Big pop anthems and the songs everyone will know." },
  { track: "43", name: "NEON FM", file: "43-neon-fm.mp3", art: NEON_FM_ART, genre: "80s neon", cls: "is-neon", desc: "Synth, chrome and midnight drives. Pure 80s neon energy." },
  { track: "45", name: "LOBBY CLASSICS", file: "45-lobby-classics.mp3", art: LOBBY_CLASSICS_ART, genre: "Funk · disco · hip-hop", cls: "is-lobby", desc: "Funk, disco and hip-hop classics for the lobby. Golden hour groove." },
] as const;

const previewUrl = (file: string) => `/radio-preview/${file}`;
const releaseUrl = (file: string) =>
  `https://github.com/riporipoteam-ctrl/rrflux/releases/download/radio-update50/${file}`;

function useNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 1000);
    /* Exact unlock flip even if the 1s interval was throttled in a
       background tab, plus instant re-check when the tab returns. */
    const untilUnlock = UNLOCK_AT - Date.now();
    const unlockTimer = untilUnlock > 0 ? setTimeout(tick, untilUnlock + 50) : null;
    const onVisible = () => { if (!document.hidden) tick(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", tick);
    window.addEventListener("pageshow", tick);
    return () => {
      clearInterval(t);
      if (unlockTimer) clearTimeout(unlockTimer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", tick);
      window.removeEventListener("pageshow", tick);
    };
  }, []);
  return now;
}
const pad = (n: number) => String(Math.max(0, n)).padStart(2, "0");
const fmt = (v: number) => `${Math.floor(v / 60)}:${pad(Math.floor(v % 60))}`;

export default function Page() {
  const [windowsHref, setWindowsHref] = useState(WINDOWS_DOWNLOAD);
  const now = useNow();
  const locked = now === null ? true : now < UNLOCK_AT;
  const left = now === null ? 0 : Math.max(0, Math.floor((UNLOCK_AT - now) / 1000));
  const days = Math.floor(left / 86400);
  const hh = Math.floor((left % 86400) / 3600);
  const mm = Math.floor((left % 3600) / 60);
  const ss = left % 60;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const triedFallbackRef = useRef(false);
  const [station, setStation] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [playError, setPlayError] = useState(false);
  const [previewLeft, setPreviewLeft] = useState(PREVIEW_SECONDS);
  const [previewDone, setPreviewDone] = useState(false);
  const [playerOpen, setPlayerOpen] = useState(false);
  const listenedRef = useRef(0); /* seconds of preview actually heard */
  const fadeInAtRef = useRef(0);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);

  useEffect(() => {
    let c = false;
    resolveLatestWindowsDownload().then((r) => { if (!c) setWindowsHref(r.url); });
    return () => { c = true; };
  }, []);

  /* One persistent Audio object, created once — never re-created by the
     per-second countdown re-render. */
  useEffect(() => {
    const audio = new Audio();
    audio.preload = "auto";
    audioRef.current = audio;
    const onPlay = () => { setPlaying(true); setLoading(false); };
    const onPause = () => setPlaying(false);
    const onWaiting = () => setLoading(true);
    const onPlaying = () => setLoading(false);
    const onTime = () => {
      /* Fallback is the full 33-min station file: never play past the
         10:00 preview point, whatever the file length is. */
      if (audio.currentTime >= PREVIEW_SECONDS) audio.pause();
    };
    const onError = () => {
      if (!triedFallbackRef.current && audio.src.includes("/radio-preview/")) {
        triedFallbackRef.current = true;
        const file = STATIONS[Number(audio.dataset.station || 0)].file;
        audio.src = releaseUrl(file);
        audio.play().catch(() => { setLoading(false); setPlaying(false); setPlayError(true); });
        return;
      }
      setLoading(false); setPlaying(false); setPlayError(true);
    };
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("waiting", onWaiting);
    audio.addEventListener("playing", onPlaying);
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("error", onError);
    return () => { audio.pause(); audio.removeAttribute("src"); };
  }, []);

  /* Preview clock: 10:00 total across all stations. Volume fades in on
     start/switch and fades out over the final FADE_SECONDS so the cut
     at 10:00 lands in silence, not mid-lyric. */
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      const audio = audioRef.current;
      listenedRef.current = Math.min(PREVIEW_SECONDS, listenedRef.current + 0.1);
      const leftNow = PREVIEW_SECONDS - listenedRef.current;
      setPreviewLeft(leftNow);
      if (audio) {
        const fadeIn = Math.min(1, (Date.now() - fadeInAtRef.current) / (FADE_IN_SECONDS * 1000));
        const fadeOut = leftNow >= FADE_SECONDS ? 1 : Math.pow(Math.max(0, leftNow) / FADE_SECONDS, 1.5);
        audio.volume = Math.max(0, Math.min(1, fadeIn * fadeOut));
      }
      if (leftNow <= 0) {
        audio?.pause();
        if (audio) audio.volume = 1;
        setPreviewDone(true);
      }
    }, 100);
    return () => clearInterval(t);
  }, [playing]);

  const togglePreview = (index = station) => {
    const audio = audioRef.current;
    if (!audio || previewDone) return;
    if (playing && index === station) { audio.pause(); return; }
    setStation(index);
    setPlayerOpen(true);
    setPlayError(false);
    setLoading(true);
    triedFallbackRef.current = false;
    audio.dataset.station = String(index);
    /* Set src + play() synchronously inside the click handler so iOS
       Safari keeps the user-activation. No load() call: play() loads. */
    if (!audio.src.endsWith(STATIONS[index].file)) {
      audio.src = previewUrl(STATIONS[index].file);
    }
    fadeInAtRef.current = Date.now();
    audio.volume = 0; /* fade-in interval raises it */
    audio.play().catch(() => {
      if (!triedFallbackRef.current) {
        triedFallbackRef.current = true;
        audio.src = releaseUrl(STATIONS[index].file);
        audio.play().catch(() => { setLoading(false); setPlayError(true); });
      } else {
        setLoading(false);
        setPlayError(true);
      }
    });
  };

  const skip = (d: number) => togglePreview((station + d + STATIONS.length) % STATIONS.length);
  const onDragStart = (e: React.PointerEvent) => {
    const el = (e.currentTarget as HTMLElement).closest(".flux-dl-player") as HTMLElement;
    const r = el.getBoundingClientRect();
    dragRef.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onDragMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    setPos({
      x: Math.min(Math.max(8, e.clientX - dragRef.current.dx), window.innerWidth - 360),
      y: Math.min(Math.max(8, e.clientY - dragRef.current.dy), window.innerHeight - 130),
    });
  };

  return (
    <main className={`flux-dl${locked ? "" : " is-open"}`}>
      <div className="flux-dl-strip">{locked ? "FLUX REC · COMING 20.12.2026" : "FLUX REC · OUT NOW"}</div>
      <div className="flux-dl-wrap">
        <div className="flux-dl-top">
          <Link className="flux-dl-brand" href="/" aria-label="Flux home"><img src={FLUX_REC_LOGO} alt="Flux Rec" /></Link>
          <Link className="flux-dl-home" href="/">Flux home</Link>
        </div>

        <section className="flux-dl-hero" aria-label="Flux Rec launch">
          <div className="flux-dl-collage" aria-hidden="true">
            <img src={FLUX_FM_ART} alt="" />
            <img src={NEON_FM_ART} alt="" />
            <img src={LOBBY_CLASSICS_ART} alt="" />
            <div className="flux-dl-collage-logo"><img src={FLUX_REC_LOGO} alt="Flux Rec" /></div>
          </div>
          <div className="flux-dl-hero-row">
            <div>
              <strong>{locked ? "COMING 20.12.2026" : "OUT NOW"}</strong>
              <span>WELCOME TO FLUX</span>
            </div>
            <a className="flux-dl-hero-btn" href="#platforms">{locked ? "Downloads locked" : "Download"}</a>
            <a className="flux-dl-hero-btn" href="https://discord.gg/VaRBcQMbB" target="_blank" rel="noopener noreferrer" style={{background:"#5865F2",color:"#fff"}}>Join our Discord</a>
            {locked ? (
              <span className="flux-dl-hero-btn is-itch is-locked" aria-disabled="true">itch.io · Opens 20 Dec</span>
            ) : (
              <a className="flux-dl-hero-btn is-itch" href={ITCH_DOWNLOAD} target="_blank" rel="noopener noreferrer">Get it on itch.io</a>
            )}
            <div className="flux-dl-hero-platforms">WINDOWS<br />iOS · QUEST</div>
          </div>
        </section>

        <section className="flux-dl-count" aria-label="Launch countdown">
          <div>
            <strong>{locked ? "Downloads unlock in" : "Downloads are open"}</strong>
            <span>{locked ? "20.12.2026" : "20.12.2026 · OUT NOW"}</span>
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
              <p className="flux-dl-kicker">Music</p>
              <h2>Flux Radio</h2>
              <p>10-minute preview before launch — one shared clock across all stations, fading out at the end. Drag the player anywhere.</p>
            </div>
            <div className="flux-dl-preview-time" role="timer">
              {previewDone ? "Preview ended" : `${fmt(previewLeft)} preview left`}
            </div>
          </div>
          {STATIONS.map((st, i) => (
            <article key={st.name} className={`flux-dl-station ${st.cls}${station === i && playerOpen ? " is-active" : ""}`}>
              <img className="flux-dl-station-art" src={st.art} alt={`${st.name} station artwork`} />
              <div className="flux-dl-station-shade" aria-hidden="true" />
              <div className="flux-dl-station-copy">
                <small>{st.track} · {st.genre}</small>
                <h3>{st.name}</h3>
                <p>{st.desc}</p>
                <button type="button" disabled={previewDone} aria-pressed={playing && station === i} className="flux-dl-preview-pill" onClick={() => togglePreview(i)}>
                  {loading && station === i ? "Loading…" : playing && station === i ? "❚❚ Pause" : "▶ Preview Station"}
                </button>
                {playError && station === i && (
                  <span className="flux-dl-play-error" role="alert">Couldn’t start the stream — tap Preview again.</span>
                )}
              </div>
              {playing && station === i && (
                <div className="flux-dl-eq" aria-hidden="true"><i /><i /><i /><i /><i /></div>
              )}
            </article>
          ))}
        </section>

        <h2 className="flux-dl-section-title" id="platforms">Download Flux Rec</h2>
        <p className="flux-dl-sub">
          {locked
            ? "Downloads are locked until launch — 20 December 2026. Windows is the supported route; iOS and Quest are beta."
            : "Downloads are open. Pick your platform. Windows is the supported launch route; iOS and Quest are beta."}
        </p>
        <div className="flux-dl-grid">
          {PLATFORM_DOWNLOADS.map((p) => (
            <section key={p.id} aria-label={`Download Flux Rec for ${p.label}`} className={`flux-dl-card${p.id === "windows" ? " is-main" : ""}`}>
              <div className="flux-dl-icon" aria-hidden="true">{p.label[0]}</div>
              <h3>{p.label}</h3>
              <p className="flux-dl-detail">{p.detail}</p>
              <span className="flux-dl-badge">{locked ? "LOCKED" : BADGES[p.id]}</span>
              <p className="flux-dl-note">{NOTES[p.id]}</p>
              {locked ? (
                <span className="flux-dl-btn is-locked" aria-disabled="true">🔒 Opens 20 Dec</span>
              ) : (
                <a className="flux-dl-btn" href={p.id === "windows" ? windowsHref : p.href}>Download for {p.label}</a>
              )}
              {p.id === "windows" && (locked ? (
                <span className="flux-dl-btn is-itch is-locked" aria-disabled="true">🔒 itch.io · Opens 20 Dec</span>
              ) : (
                <a className="flux-dl-btn is-itch" href={ITCH_DOWNLOAD} target="_blank" rel="noopener noreferrer">Also on itch.io</a>
              ))}
            </section>
          ))}
        </div>

        <section className="flux-dl-warn" aria-label="Windows SmartScreen help">
          <h3>Windows SmartScreen?</h3>
          <p>
            The launcher is unsigned, so Windows may warn. Only continue if
            you downloaded it from flux.sitey.my — choose More info, then Run
            anyway. Never disable Windows Security.
          </p>
        </section>

        {playerOpen && (
          <div className="flux-dl-player" role="region" aria-label="Radio player" style={pos ? { left: pos.x, top: pos.y, right: "auto", bottom: "auto" } : undefined}>
            <div className="flux-dl-player-drag" onPointerDown={onDragStart} onPointerMove={onDragMove} onPointerUp={() => { dragRef.current = null; }} title="Drag to move">
              <img className="flux-dl-player-thumb" src={STATIONS[station].art} alt="" />
              <div className="flux-dl-player-meta">
                <strong>{STATIONS[station].name}</strong>
                <span><em>PREVIEW</em> {STATIONS[station].genre}</span>
              </div>
              <span className="flux-dl-player-grip" aria-hidden="true">⠿</span>
            </div>
            <div className="flux-dl-player-controls">
              <button type="button" aria-label="Previous station" onClick={() => skip(-1)}>⏮</button>
              <button type="button" className="is-main" aria-label={playing ? "Pause" : "Play"} onClick={() => togglePreview(station)}>{loading ? "…" : playing ? "❚❚" : "▶"}</button>
              <button type="button" aria-label="Next station" onClick={() => skip(1)}>⏭</button>
              <button type="button" aria-label="Close player" onClick={() => { audioRef.current?.pause(); setPlayerOpen(false); }}>✕</button>
            </div>
            <div className="flux-dl-player-time">
              <span>{fmt(PREVIEW_SECONDS - previewLeft)}</span>
              <div className="flux-dl-player-bar" role="progressbar" aria-label="Preview progress" aria-valuemin={0} aria-valuemax={PREVIEW_SECONDS} aria-valuenow={Math.floor(PREVIEW_SECONDS - previewLeft)}>
                <i style={{ width: `${((PREVIEW_SECONDS - previewLeft) / PREVIEW_SECONDS) * 100}%` }} />
              </div>
              <span>{fmt(PREVIEW_SECONDS)}</span>
            </div>
            {previewLeft <= FADE_SECONDS && !previewDone && (
              <div className="flux-dl-player-fade">Preview fading out…</div>
            )}
            {previewDone && (
              <div className="flux-dl-player-fade">Preview ended — full stations at launch.</div>
            )}
          </div>
        )}

        <p className="flux-dl-foot">
          <a href="https://discord.gg/VaRBcQMbB" target="_blank" rel="noopener noreferrer">Discord</a> ·{" "}
          <Link href="/help/">Help</Link> · <Link href="/support/">Support</Link> ·{" "}
          <Link href="/conduct/">Code of Conduct</Link> · <Link href="/">Flux home</Link>
        </p>
      </div>
    </main>
  );
}
