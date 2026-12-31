"use client";

import { useEffect, useState } from "react";
import { FLUXREC_MARK_DATA_URL } from "@/components/shared/fluxrec-mark";
import Link from "next/link";
import {
  PLATFORM_DOWNLOADS,
  WINDOWS_DOWNLOAD,
  ITCH_DOWNLOAD,
} from "@/components/landing/platform-downloads";

/**
 * Signed-out welcome experience for flux.sitey.my root.
 * Slide 1: Welcome to Flux (the social site).
 * Slide 2: Welcome to Flux Rec (the game) + download.
 *
 * The download button always resolves the LATEST launcher release from
 * GitHub at runtime, so publishing a new release updates the button
 * automatically — no site redeploy needed.
 */

// IMPORTANT: never use releases/latest here. The repo also publishes
// iOS/Android/Quest releases, and GitHub's "latest" can point at one of
// those (it pointed at the iOS IPA, so the Windows button downloaded an
// .ipa). Always pick the newest Windows launcher release explicitly.
const RELEASES_API =
  "https://api.github.com/repos/riporipoteam-ctrl/rrflux/releases?per_page=100";
// Fallback if the GitHub API is unreachable / rate-limited: a known-good
// Windows launcher installer, never another platform's file.
const FALLBACK_DOWNLOAD = WINDOWS_DOWNLOAD;



type ReleaseInfo = { version: string; url: string; sizeMb: string | null };

function useLatestRelease(): ReleaseInfo {
  const [info, setInfo] = useState<ReleaseInfo>({
    version: "",
    url: FALLBACK_DOWNLOAD,
    sizeMb: null,
  });

  useEffect(() => {
    let cancelled = false;
    try {
      const cached = sessionStorage.getItem("flux-launcher-release");
      if (cached) setInfo(JSON.parse(cached) as ReleaseInfo);
    } catch { /* ignore */ }
    fetch(RELEASES_API, { headers: { Accept: "application/vnd.github+json" } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((releases) => {
        if (cancelled || !Array.isArray(releases)) return;
        // Newest Windows launcher release only: tag ripo-team-launcher-v*
        // with a FluxRec-Setup.exe asset. No fallback to other platforms.
        for (const rel of releases) {
          const tag = String(rel?.tag_name ?? "");
          if (!/^ripo-team-launcher-v/i.test(tag)) continue;
          const assets: Array<{ name: string; size: number; browser_download_url: string }> =
            Array.isArray(rel?.assets) ? rel.assets : [];
          const exe = assets.find((a) => /^FluxRec-Setup\.exe$/i.test(a.name));
          if (!exe || !/\.exe($|\?)/i.test(exe.browser_download_url)) continue;
          const next = {
            version: tag.replace(/^.*?-v/, "v") || tag,
            url: exe.browser_download_url,
            sizeMb: exe.size ? `${(exe.size / 1024 / 1024).toFixed(1)} MB` : null,
          };
          setInfo(next);
          try { sessionStorage.setItem("flux-launcher-release", JSON.stringify(next)); } catch { /* ignore */ }
          return;
        }
      })
      .catch(() => {
        /* keep fallback link */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return info;
}

const SLIDES = [
  {
    id: "flux",
    kicker: "The social side",
    title: "Welcome to Flux",
    body: "Post, share photos, follow friends and build your profile — one account for the whole Flux world. Your Flux Rec character, rooms and photos live here too.",
    image: "/flux-logo.png",
    imageAlt: "Flux logo",
    features: [
      "Posts, photos and memes in one feed",
      "Profiles synced with your Flux Rec account",
      "Daily challenges, coins and rewards",
      "Your in-game photos, straight to your profile",
    ],
  },
  {
    id: "fluxrec",
    kicker: "The game",
    title: "Welcome to Flux Rec",
    body: "The public Rec Room revival. Hang out in rooms, play games with friends, build your own worlds with the Maker Pen and earn tokens as you play.",
    image: FLUXREC_MARK_DATA_URL,
    imageAlt: "Flux Rec logo",
    features: [
      "Rooms, games and hangouts with friends",
      "Create your own rooms and inventions",
      "Custom clothing, backpack items and a store",
      "Challenges that pay real in-game tokens",
    ],
  },
] as const;

export function WelcomeLanding() {
  const [slide, setSlide] = useState(0);
  const release = useLatestRelease();

  useEffect(() => {
    const t = setInterval(() => setSlide((s) => (s + 1) % SLIDES.length), 7000);
    return () => clearInterval(t);
  }, [slide]);

  const current = SLIDES[slide];

  return (
    <main className="flux-landing">
      <style>{`
        .flux-landing{min-height:100dvh;background:radial-gradient(1100px 600px at 80% -10%,rgba(29,155,240,.28),transparent 60%),radial-gradient(900px 500px at -10% 110%,rgba(29,155,240,.16),transparent 60%),#050b14;color:#e7f3fe;font-family:inherit;display:flex;flex-direction:column}
        .flux-landing-top{display:flex;align-items:center;justify-content:space-between;padding:18px clamp(16px,4vw,44px)}
        .flux-landing-brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:20px;letter-spacing:.2px}
        .flux-landing-brand img{width:56px;height:56px;border-radius:14px;object-fit:contain;background:#fff;padding:5px;box-sizing:border-box;box-shadow:0 8px 24px rgba(29,155,240,.45)}.flux-landing-brand small{display:block;font-size:11px;letter-spacing:.22em;color:#5db9f5;font-weight:800}.flux-landing-links{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.flux-landing-links a{color:#d7ebfb;text-decoration:none;font-weight:700;font-size:15px;padding:9px 14px;border-radius:999px}.flux-landing-links a:hover{background:rgba(29,155,240,.16);color:#fff}@media(max-width:760px){.flux-landing-links{display:none}}
        .flux-landing-signin{color:#e7f3fe;text-decoration:none;font-weight:700;border:1px solid rgba(125,190,245,.45);padding:9px 18px;border-radius:999px;background:rgba(13,32,54,.55)}
        .flux-landing-signin:hover{border-color:#1d9bf0}
        .flux-landing-hero{flex:1;display:grid;grid-template-columns:1.05fr .95fr;gap:clamp(20px,4vw,56px);align-items:center;padding:12px clamp(16px,4vw,44px) 8px;max-width:1240px;width:100%;margin:0 auto;box-sizing:border-box}
        @media(max-width:860px){.flux-landing-hero{grid-template-columns:1fr;text-align:center}}
        .flux-landing-kicker{color:#5db9f5;font-weight:800;letter-spacing:.16em;text-transform:uppercase;font-size:13px;margin:0 0 10px}
        .flux-landing-title{font-size:clamp(40px,6.5vw,72px);line-height:1.02;margin:0 0 16px;font-weight:900}
        .flux-landing-title span{color:#1d9bf0}
        .flux-landing-body{font-size:clamp(16px,2vw,19px);line-height:1.55;color:#b9d6ee;margin:0 0 22px;max-width:34em}
        @media(max-width:860px){.flux-landing-body{margin-inline:auto}}
        .flux-landing-features{list-style:none;margin:0 0 30px;padding:0;display:grid;gap:10px;text-align:left}
        @media(max-width:860px){.flux-landing-features{max-width:420px;margin-inline:auto;margin-bottom:30px}}
        .flux-landing-features li{display:flex;gap:10px;align-items:flex-start;color:#d7ebfb;font-size:15.5px}
        .flux-landing-features li::before{content:"";flex:0 0 auto;width:9px;height:9px;border-radius:50%;background:#1d9bf0;margin-top:7px;box-shadow:0 0 12px rgba(29,155,240,.8)}
        .flux-landing-ctas{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
        @media(max-width:860px){.flux-landing-ctas{justify-content:center}}
        .flux-landing-download{display:inline-flex;flex-direction:column;align-items:center;gap:1px;background:linear-gradient(180deg,#2ea9f7,#1283d6);color:#fff;text-decoration:none;font-weight:900;font-size:18px;padding:14px 30px;border-radius:16px;box-shadow:0 12px 34px rgba(29,155,240,.4);transition:transform .15s ease,box-shadow .15s ease}
        .flux-landing-download:hover{transform:translateY(-2px);box-shadow:0 16px 40px rgba(29,155,240,.55)}
        .flux-landing-download small{font-weight:600;font-size:12.5px;opacity:.92}
        .flux-landing-create{display:inline-flex;align-items:center;color:#e7f3fe;text-decoration:none;font-weight:800;font-size:16px;padding:15px 26px;border-radius:16px;border:1px solid rgba(125,190,245,.45);background:rgba(13,32,54,.55)}
        .flux-landing-create:hover{border-color:#1d9bf0}
        .flux-landing-discord{display:inline-flex;align-items:center;gap:9px;color:#fff;text-decoration:none;font-weight:800;font-size:16px;padding:15px 26px;border-radius:16px;background:#5865F2;box-shadow:0 12px 34px rgba(88,101,242,.4);transition:transform .15s ease,box-shadow .15s ease}
        .flux-landing-discord:hover{transform:translateY(-2px);box-shadow:0 16px 40px rgba(88,101,242,.55)}
        .flux-landing-platforms{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:18px;max-width:640px}
        @media(max-width:860px){.flux-landing-platforms{grid-template-columns:repeat(2,minmax(0,1fr));margin-inline:auto}}
        .flux-landing-platform{display:flex;flex-direction:column;gap:2px;padding:12px 14px;border-radius:14px;border:1px solid rgba(125,190,245,.28);background:rgba(10,24,42,.62);color:#e7f3fe;text-decoration:none;transition:border-color .15s ease,transform .15s ease,background .15s ease}
        .flux-landing-platform:hover{border-color:#1d9bf0;transform:translateY(-2px);background:rgba(16,42,70,.78)}
        .flux-landing-platform strong{font-size:15px}
        .flux-landing-platform.is-itch{border-color:rgba(250,92,92,.55);background:linear-gradient(160deg,rgba(60,18,28,.72),rgba(10,24,42,.62))}
        .flux-landing-platform.is-itch:hover{border-color:#fa5c5c}
        .flux-landing-download:focus-visible,.flux-landing-create:focus-visible,.flux-landing-discord:focus-visible,.flux-landing-platform:focus-visible{outline:3px solid #7dd3fc;outline-offset:3px}
        .flux-landing-platform small{color:#93b9d8;font-size:12px;line-height:1.35}
        .flux-landing-art{position:relative;border-radius:26px;overflow:hidden;border:1px solid rgba(125,190,245,.3);background:linear-gradient(160deg,rgba(18,52,88,.85),rgba(6,18,34,.9));box-shadow:0 30px 70px rgba(0,0,0,.5);aspect-ratio:4/3;display:flex;align-items:center;justify-content:center}
        .flux-landing-art img{width:100%;height:100%;object-fit:cover;display:block;animation:fluxLandingIn .55s ease both}
        .flux-landing-art img.contain{object-fit:contain;padding:9%;box-sizing:border-box;background:radial-gradient(420px 320px at 50% 42%,rgba(255,255,255,.98),rgba(214,236,255,.94))}.flux-apply-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px;max-width:1240px;width:100%;margin:8px auto 0;padding:10px clamp(16px,4vw,44px) 4px;box-sizing:border-box}.flux-apply-cards a{display:block;padding:22px;border-radius:22px;border:1px solid rgba(125,190,245,.32);background:linear-gradient(150deg,rgba(16,48,86,.9),rgba(6,18,34,.92));color:#e7f3fe;text-decoration:none;transition:border-color .15s ease,transform .15s ease}.flux-apply-cards a:hover{border-color:#1d9bf0;transform:translateY(-2px)}.flux-apply-cards strong{display:block;font-size:20px;margin-bottom:7px}.flux-apply-cards span{color:#a9cbe8;font-size:15px;line-height:1.55}.flux-apply-cards em{display:block;margin-top:12px;color:#5db9f5;font-style:normal;font-weight:900}
        @keyframes fluxLandingIn{from{opacity:0;transform:scale(1.04)}to{opacity:1;transform:scale(1)}}
        .flux-landing-fade{animation:fluxLandingFade .45s ease both}
        @keyframes fluxLandingFade{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
        .flux-landing-nav{display:flex;align-items:center;justify-content:center;gap:14px;padding:14px 16px 6px}
        .flux-landing-arrow{width:40px;height:40px;border-radius:50%;border:1px solid rgba(125,190,245,.45);background:rgba(13,32,54,.6);color:#e7f3fe;font-size:18px;cursor:pointer}
        .flux-landing-arrow:hover{border-color:#1d9bf0}
        .flux-landing-dot{width:10px;height:10px;border-radius:999px;border:0;background:rgba(125,190,245,.35);cursor:pointer;padding:0;transition:all .2s ease}
        .flux-landing-dot.active{width:30px;background:#1d9bf0}
        .flux-landing-foot{text-align:center;color:#7fa8c9;font-size:13.5px;padding:10px 16px 26px}
        .flux-landing-foot a{color:#5db9f5}
      `}</style>

      <header className="flux-landing-top">
        <div className="flux-landing-brand">
          <img src={FLUXREC_MARK_DATA_URL} alt="Flux Rec logo" />
          <span>Flux Rec<small>FLUX SOCIAL</small></span>
        </div>
        <nav className="flux-landing-links" aria-label="Flux Rec">
          <Link href="/download/">Download</Link>
          <Link href="/creators">Creators</Link>
          <Link href="/moderators">Moderators</Link>
          <Link href="/support">Support</Link>
        </nav>
        <Link className="flux-landing-signin" href="/login">
          Sign in
        </Link>
      </header>

      <section className="flux-landing-hero">
        <div key={current.id} className="flux-landing-fade">
          <p className="flux-landing-kicker">{current.kicker}</p>
          <h1 className="flux-landing-title">
            Welcome to{" "}
            <span>{current.id === "flux" ? "Flux" : "Flux Rec"}</span>
          </h1>
          <p className="flux-landing-body">{current.body}</p>
          <ul className="flux-landing-features">
            {current.features.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          <div className="flux-landing-ctas">
            <Link className="flux-landing-download" href="/download/">
              Download — OUT NOW
              <small>
                Out now · Windows launcher
                {release.version ? ` · ${release.version}` : ""}
                {release.sizeMb ? ` · ${release.sizeMb}` : ""} · free
              </small>
            </Link>
            <Link className="flux-landing-create" href="/signup">
              Create account
            </Link>
            <a className="flux-landing-discord" href="https://discord.gg/VaRBcQMbB" target="_blank" rel="noopener noreferrer">
              Join our Discord
            </a>
          </div>
          <div className="flux-landing-platforms" aria-label="Download Flux Rec by platform">
            {PLATFORM_DOWNLOADS.map((p) => (
              <Link
                key={p.id}
                className="flux-landing-platform"
                href="/download/"
              >
                <strong>{p.label}</strong>
                <small>{p.detail}</small>
              </Link>
            ))}
            <a className="flux-landing-platform is-itch" href={ITCH_DOWNLOAD} target="_blank" rel="noopener noreferrer">
              <strong>itch.io</strong>
              <small>Windows · Out now</small>
            </a>
          </div>
        </div>

        <div className="flux-landing-art">
          <img
            key={current.id}
            src={current.image}
            alt={current.imageAlt}
            className="contain"
          />
        </div>
      </section>

      <section className="flux-apply-cards" aria-label="Apply to Flux Rec programs">
        <Link href="/creators">
          <strong>★ Content Creator Program</strong>
          <span>Verified badge in game + Support button for your fans. 200–500 followers can qualify, 1,000+ can qualify directly.</span>
          <em>Apply as a Creator →</em>
        </Link>
        <Link href="/moderators">
          <strong>🛡 Volunteer Moderators</strong>
          <span>Help keep Flux Rec safe and friendly. See what moderators do, the time it takes, and how to apply.</span>
          <em>Apply as a Moderator →</em>
        </Link>
      </section>

      <nav className="flux-landing-nav" aria-label="Welcome slides">
        <button
          type="button"
          className="flux-landing-arrow"
          aria-label="Previous slide"
          onClick={() => setSlide((s) => (s + SLIDES.length - 1) % SLIDES.length)}
        >
          ‹
        </button>
        {SLIDES.map((s, i) => (
          <button
            key={s.id}
            type="button"
            aria-label={s.title}
            className={`flux-landing-dot${i === slide ? " active" : ""}`}
            onClick={() => setSlide(i)}
          />
        ))}
        <button
          type="button"
          className="flux-landing-arrow"
          aria-label="Next slide"
          onClick={() => setSlide((s) => (s + 1) % SLIDES.length)}
        >
          ›
        </button>
      </nav>

      <footer className="flux-landing-foot">
        One account for Flux and Flux Rec — sign in with your game username and password. <Link href="/creators">Creators</Link> · <Link href="/moderators">Moderators</Link> · <Link href="/download/">Download</Link> · <Link href="/conduct">Code of Conduct</Link> · <Link href="/support">Support</Link>
      </footer>
    </main>
  );
}

/** Signed-in home banner: compact download card, stacked on mobile. */
export function DownloadBanner() {
  const release = useLatestRelease();
  return (
    <section aria-label="Download Flux Rec" className="flux-dl-banner">
      <style>{`
        .flux-dl-banner{display:grid;grid-template-areas:"icon text button";grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:14px;padding:16px 18px;margin:12px 16px;border-radius:20px;background:linear-gradient(135deg,#0a1626,#123a63);border:1px solid rgba(29,155,240,.45);color:#fff;box-sizing:border-box}
        .flux-dl-banner-icon{grid-area:icon;width:52px;height:52px;border-radius:14px;object-fit:contain;display:block}
        .flux-dl-banner-text{grid-area:text;min-width:0}
        .flux-dl-banner-text strong{display:block;font-size:18px;line-height:1.25;overflow-wrap:break-word}
        .flux-dl-banner-text span{display:block;margin-top:3px;opacity:.85;font-size:14px;line-height:1.45;overflow-wrap:break-word}
        .flux-dl-banner-btn{grid-area:button;background:#1d9bf0;color:#fff;font-weight:800;font-size:15px;line-height:1.2;padding:12px 20px;border-radius:999px;white-space:nowrap;text-decoration:none;text-align:center;box-sizing:border-box}
        .flux-dl-banner-btn:hover{background:#1283d6}
        @media(max-width:640px){
          .flux-dl-banner{grid-template-areas:"icon text" "button button";grid-template-columns:48px minmax(0,1fr);gap:10px 12px;padding:14px;margin:10px 12px;border-radius:18px}
          .flux-dl-banner-icon{width:48px;height:48px}
          .flux-dl-banner-text strong{font-size:17px}
          .flux-dl-banner-text span{font-size:13.5px}
          .flux-dl-banner-btn{width:100%;padding:13px 16px;font-size:16px}
        }
      `}</style>
      <img className="flux-dl-banner-icon" src={FLUXREC_MARK_DATA_URL} width={52} height={52} alt="Flux Rec" />
      <div className="flux-dl-banner-text">
        <strong>Welcome to Flux Rec</strong>
        <span>
          OUT NOW — the public Rec Room revival. Download the game{release.version ? ` (${release.version})` : ""}.
        </span>
      </div>
      <Link className="flux-dl-banner-btn" href="/download/">
        Download — OUT NOW
      </Link>
    </section>
  );
}
