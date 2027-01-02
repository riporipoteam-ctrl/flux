"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, ChevronRight, Download, Newspaper, Warehouse } from "lucide-react";
import { WINDOWS_DOWNLOAD } from "@/components/landing/platform-downloads";
import { assetUrl } from "@/lib/asset-url";
import { FluxRecLogo, SNOW_LOGO_DATA_URL } from "@/components/recnet/flux-rec-logo";

/**
 * Signed-out landing for flux.sitey.my root, rec.net home structure:
 * top bar + grey strip, hero band with three cards, News/Events/Rooms
 * pills, featured panel + feed panel. Only branding swap is the Flux
 * Rec snow logo + FLUX REC wordmark. Download stays reachable in the
 * top bar, hero card and CTA. No mobile platform claims.
 *
 * The download button always resolves the LATEST Windows launcher
 * release from GitHub at runtime, so publishing a new release updates
 * the button automatically — no site redeploy needed. Never use
 * releases/latest: it can point at another platform's release.
 */
const RELEASES_API =
  "https://api.github.com/repos/riporipoteam-ctrl/rrflux/releases?per_page=100";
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

// Exact snow logo, embedded (public/brand/flux-rec-snow-logo.png does not exist in repo).
const SNOW_LOGO = SNOW_LOGO_DATA_URL;

function TopBar() {
  return (
    <>
      <header className="rn-topbar">
        <Link className="rn-topbar-brand" href="/" aria-label="Flux Rec home">
          <FluxRecLogo size={56} />
        </Link>
        <nav aria-label="Flux Rec">
          <Link href="/shop">Shop</Link>
          <Link href="/creators">Creator Hub</Link>
        </nav>
        <div className="rn-topbar-right">
          <Link className="rn-login-pill" href="/login">Login</Link>
          <Link className="rn-download-pill" href="/download/">
            <Download className="h-5 w-5" aria-hidden /> Download
          </Link>
        </div>
      </header>
      <div className="rn-topbar-strip" aria-hidden="true" />
    </>
  );
}

export function WelcomeLanding() {
  const release = useLatestRelease();
  return (
    <main className="flux-landing rn-standalone">
      <TopBar />

      <section className="rn-hero-band" aria-label="Welcome to Flux Rec">
        <div className="rn-hero-inner">
          <h1 className="rn-landing-title">Welcome to Flux Rec</h1>
          <p className="rn-landing-sub">
            The public Rec Room revival. Hang out in rooms, play games with
            friends, build your own worlds and share your photos — one
            account for the game and the social side.
          </p>
          <div className="rn-hero-row">
            <Link href="/creators" className="rn-hero-card">
              <span className="rn-hero-art">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={SNOW_LOGO} alt="" className="is-logo" />
              </span>
              <span className="rn-hero-caption">
                <span>Creator Hub<small>Programs, rewards and creator tools</small></span>
                <ChevronRight aria-hidden />
              </span>
            </Link>
            <Link href="/download/" className="rn-hero-card">
              <span className="rn-hero-art">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={assetUrl("/game-thumbs/FluxRecPoster.jpg")} alt="" />
              </span>
              <span className="rn-hero-caption">
                <span>
                  Download For Free
                  <small>
                    Windows launcher{release.version ? ` · ${release.version}` : ""}
                    {release.sizeMb ? ` · ${release.sizeMb}` : ""}
                  </small>
                </span>
                <ChevronRight aria-hidden />
              </span>
            </Link>
            <Link href="/rooms" className="rn-hero-card">
              <span className="rn-hero-art">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={assetUrl("/game-thumbs/flux-farming-hero.png")} alt="" />
              </span>
              <span className="rn-hero-caption">
                <span>Rooms<small>See what players are building</small></span>
                <ChevronRight aria-hidden />
              </span>
            </Link>
          </div>
        </div>
      </section>

      <nav className="rn-section-pills" aria-label="Sections">
        <Link href="/news"><Newspaper className="h-4 w-4" aria-hidden /> News</Link>
        <Link href="/events"><CalendarDays className="h-4 w-4" aria-hidden /> Events</Link>
        <Link href="/rooms"><Warehouse className="h-4 w-4" aria-hidden /> Rooms</Link>
      </nav>

      <div className="rn-landing-body">
        <div className="rn-landing-cols">
          <aside className="rn-featured-panel" aria-label="Why Flux Rec">
            <h2>Why Flux Rec</h2>
            <hr className="rn-divider" />
            <ul className="rn-feature-list">
              <li>Rooms, games and hangouts with friends</li>
              <li>Create your own rooms and inventions</li>
              <li>Custom clothing, backpack items and a store</li>
              <li>Challenges that pay real in-game tokens</li>
              <li>Your in-game photos, straight to your profile</li>
            </ul>
            <div className="rn-landing-ctas">
              <Link className="rn-download-cta" href="/download/">
                Download — OUT NOW
                <small>Free · Windows launcher{release.version ? ` · ${release.version}` : ""}</small>
              </Link>
            </div>
          </aside>

          <section className="rn-feed-panel" aria-label="Get started">
            <h2>Take a look at what&apos;s happening in Flux Rec</h2>
            <hr className="rn-divider" />
            <p style={{ color: "#bdbdbd", margin: "0 0 16px" }}>
              Browse rooms, events and news without an account, or create a
              free account to post photos, follow friends and sync your
              Flux Rec profile.
            </p>
            <div className="rn-landing-ctas" style={{ marginTop: 0 }}>
              <Link className="rn-download-cta" href="/signup">Create account</Link>
              <a
                className="rn-login-pill"
                href="https://discord.gg/VaRBcQMbB"
                target="_blank"
                rel="noopener noreferrer"
                style={{ padding: "10px 20px", fontSize: 15 }}
              >
                Join our Discord
              </a>
            </div>
            <div className="rn-apply-row">
              <Link href="/creators" className="rn-apply-card">
                <strong>Content Creator Program</strong>
                <span>Verified badge in game + Support button for your fans. 200–500 followers can qualify, 1,000+ can qualify directly.</span>
                <em>Apply as a Creator →</em>
              </Link>
              <Link href="/moderators" className="rn-apply-card">
                <strong>Volunteer Moderators</strong>
                <span>Help keep Flux Rec safe and friendly. See what moderators do, the time it takes, and how to apply.</span>
                <em>Apply as a Moderator →</em>
              </Link>
            </div>
          </section>
        </div>
      </div>

      <footer className="rn-landing-foot">
        <span>One account for Flux and Flux Rec — sign in with your game username and password.</span>
        <Link href="/download/">Download</Link>
        <Link href="/creators">Creators</Link>
        <Link href="/moderators">Moderators</Link>
        <Link href="/radio">Radio</Link>
        <Link href="/conduct">Code of Conduct</Link>
        <Link href="/support">Support</Link>
        <a href="https://discord.gg/VaRBcQMbB" target="_blank" rel="noopener noreferrer">Discord</a>
      </footer>
    </main>
  );
}

/** Signed-in home banner: compact download card, stacked on mobile. */
export function DownloadBanner() {
  const release = useLatestRelease();
  return (
    <section aria-label="Download Flux Rec" className="flux-dl-banner">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="flux-dl-banner-icon" src={SNOW_LOGO} width={52} height={52} alt="Flux Rec" />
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
