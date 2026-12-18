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
  ios: "Beta. Flux Rec iOS IPA for Sideloadly. Sign it with your Apple ID; free signing needs a refresh every 7 days.",
  quest: "Beta, untested on headset. Developer Mode on: copy the OBB to Headset/Android/obb/com.AgainstGravity.RecRoom/, install the APK with SideQuest, then launch from Library > Unknown Sources.",
};
const BADGES: Record<string, string> = { windows: "RECOMMENDED", ios: "BETA", quest: "BETA" };

const STATIONS = [
  { track: "42", label: "42 \u00b7 FLUX FM", name: "FLUX FM", first: "FLUX", second: "FM", file: "42-flux-fm.mp3", genre: "Pop anthems", cls: "is-flux", desc: "The sound of Flux Rec. Big pop anthems and the songs everyone will know." },
  { track: "43", label: "43 \u00b7 NEON FM", name: "NEON FM", first: "NEON", second: "FM", file: "43-neon-fm.mp3", genre: "80s neon", cls: "is-neon", desc: "Synth, chrome and midnight drives. Pure 80s neon energy." },
  { track: "45", label: "45 \u00b7 LOBBY CLASSICS", name: "LOBBY CLASSICS", first: "LOBBY", second: "CLASSICS", file: "45-lobby-classics.mp3", genre: "Funk \u00b7 disco \u00b7 hip-hop", cls: "is-lobby", desc: "Funk, disco and hip-hop classics for the lobby. Golden hour groove." },
] as const;
type Station = (typeof STATIONS)[number];

/* Professional station logo: square typographic tile with an EQ mark.
   Pure SVG/CSS (see .flux-dl-logo in flux-download-rockstar.css) so it
   is crisp and uncropped at card size and popup-thumbnail size alike. */
function StationLogo({ st, small = false }: { st: Station; small?: boolean }) {
  return (
    <span className={`flux-dl-logo ${st.cls}${small ? " is-small" : ""}`} role="img" aria-label={`${st.name} logo`}>
      <span className="flux-dl-logo-eq" aria-hidden="true"><i /><i /><i /><i /><i /></span>
      <span className="flux-dl-logo-track" aria-hidden="true">{st.track}</span>
      <span className="flux-dl-logo-name" aria-hidden="true">
        <b>{st.first}</b>
        <em>{st.second}</em>
      </span>
    </span>
  );
}

const stationUrl = (file: string) =>
  `https://github.com/riporipoteam-ctrl/rrflux/releases/download/radio-update50/${file}`;

function useNow() {
  // Start null so the prerendered HTML and first client render match
  // exactly (a live clock here caused hydration mismatch, which can
  // leave buttons dead). The real time lands on mount.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}
const pad = (n: number) => String(Math.max(0, n)).padStart(2, "0");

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
  const [station, setStation] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [playError, setPlayError] = useState(false);
  const [previewLeft, setPreviewLeft] = useState(PREVIEW_SECONDS);
  const [previewDone, setPreviewDone] = useState(false);
  const [playerOpen, setPlayerOpen] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [duration, setDuration] = useState(0);
  const [pos, setPos] = useState<{x:number;y:number}|null>(null);
  const dragRef = useRef<{dx:number;dy:number}|null>(null);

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
    setPlayerOpen(true);
    setPlayError(false);
    setLoading(true);
    // Always (re)load explicitly: setting src alone and calling play()
    // straight away silently fails in some browsers when the file is a
    // large redirected MP3. load() + play() in the click handler keeps
    // the user-activation, and the loading state shows progress instead
    // of looking broken while it buffers.
    audio.src = stationUrl(STATIONS[index].file);
    audio.load();
    try {
      await audio.play();
      setPlaying(true);
    } catch {
      setPlaying(false);
      setLoading(false);
      setPlayError(true);
    }
  };

  const fmt = (v:number) => `${Math.floor(v/60)}:${pad(Math.floor(v%60))}`;
  const skip = (d:number) => void togglePreview((station + d + STATIONS.length) % STATIONS.length);
  const onDragStart = (e: React.PointerEvent) => {
    const el = (e.currentTarget as HTMLElement).closest(".flux-dl-player") as HTMLElement;
    const r = el.getBoundingClientRect();
    dragRef.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onDragMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    setPos({ x: Math.min(Math.max(8, e.clientX - dragRef.current.dx), window.innerWidth - 340), y: Math.min(Math.max(8, e.clientY - dragRef.current.dy), window.innerHeight - 120) });
  };

  return (
    <main className="flux-dl" data-banner={locked ? "FLUX REC · COMING 20.12.2026" : "FLUX REC · OUT NOW"}>
      <div className="flux-dl-wrap">
        <div className="flux-dl-top">
          <Link className="flux-dl-brand" href="/">flux<small>REC</small></Link>
          <Link className="flux-dl-home" href="/">Flux home</Link>
        </div>

        <p className="flux-dl-kicker">Flux Rec · Launch 20.12.2026</p>
        <h1>Download Flux Rec</h1>
        <p className="flux-dl-sub">
          {locked
            ? "Downloads are locked until launch — 20 December 2026. No sign-in needed when they open. Windows is the supported route; iOS and Quest are beta."
            : "Downloads are open. Pick your platform — no sign-in needed. Windows is the supported launch route; iOS and Quest are beta."}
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
              <p>10-minute preview before launch. Drag the player anywhere.</p>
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
            {STATIONS.map((st, i) => (
              <article key={st.label} className={`flux-dl-station ${st.cls}${station === i && playerOpen ? " is-active" : ""}`}>
                <StationLogo st={st} />
                <div className="flux-dl-station-copy">
                  <h3>{st.label}</h3>
                  <p>{st.desc}</p>
                  <small>{st.genre}</small>
                  <button type="button" disabled={previewDone} aria-pressed={playing && station === i} className="flux-dl-preview-pill" onClick={() => void togglePreview(i)}>
                    {loading && station === i ? "Loading\u2026" : playing && station === i ? "\u275a\u275a Pause" : "\u25b6 Preview Station"}
                  </button>
                  {playError && station === i && (
                    <span className="flux-dl-play-error" role="alert">Couldn’t start the stream — tap Preview again.</span>
                  )}
                </div>
              </article>
            ))}
          </div>
          <audio ref={audioRef} preload="none" onPause={() => setPlaying(false)} onPlay={() => { setPlaying(true); setLoading(false); }} onPlaying={() => setLoading(false)} onWaiting={() => setLoading(true)} onCanPlay={() => setLoading(false)} onError={() => { setLoading(false); setPlaying(false); setPlayError(true); }} onTimeUpdate={(e) => setElapsed(e.currentTarget.currentTime)} onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)} />
        </section>

        <div className="flux-dl-grid">
          {PLATFORM_DOWNLOADS.filter((p) => p.id !== "android").map((p) => (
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

        {playerOpen && (
          <div className="flux-dl-player" role="region" aria-label="Radio player" style={pos ? { left: pos.x, top: pos.y, right: "auto", bottom: "auto" } : undefined}>
            <div className="flux-dl-player-drag" onPointerDown={onDragStart} onPointerMove={onDragMove} onPointerUp={() => { dragRef.current = null; }} title="Drag to move">
              <StationLogo st={STATIONS[station]} small />
              <div className="flux-dl-player-meta">
                <strong>{STATIONS[station].name}</strong>
                <span><em>PREVIEW</em> {STATIONS[station].genre} · {previewDone ? "Preview ended" : `${fmt(previewLeft)} preview left`}</span>
              </div>
              <span className="flux-dl-player-grip" aria-hidden="true">⠿</span>
            </div>
            <div className="flux-dl-player-controls">
              <button type="button" aria-label="Previous station" onClick={() => skip(-1)}>⏮</button>
              <button type="button" className="is-main" aria-label={playing ? "Pause" : "Play"} onClick={() => void togglePreview(station)}>{loading ? "…" : playing ? "❚❚" : "▶"}</button>
              <button type="button" aria-label="Next station" onClick={() => skip(1)}>⏭</button>
              <button type="button" aria-label="Close player" onClick={() => { audioRef.current?.pause(); setPlaying(false); setPlayerOpen(false); }}>✕</button>
            </div>
            <div className="flux-dl-player-time">
              <span>{fmt(elapsed)}</span>
              <div className="flux-dl-player-bar"><i style={{ width: `${duration ? Math.min(100, (elapsed / duration) * 100) : 0}%` }} /></div>
              <span>{duration ? fmt(duration) : "--:--"}</span>
            </div>
          </div>
        )}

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
