"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PLATFORM_DOWNLOADS, WINDOWS_DOWNLOAD, resolveLatestWindowsDownload } from "@/components/landing/platform-downloads";

const NOTES: Record<string, string> = {
  windows:
    "The Flux Rec launcher for Windows. Install it once — it keeps the game updated automatically.",
  android:
    "Install the Flux Rec app and tap Play once: it downloads and installs the game (1.4 GB), connects to Flux Rec servers, and launches. Allow the install and connection prompts on first run.",
  ios:
    "Flux Rec iOS IPA for Sideloadly. Sign it with your Apple ID; free signing needs a refresh every 7 days.",
  quest:
    "Standalone Quest beta (untested on headset). Developer Mode on: copy the OBB to Headset/Android/obb/com.AgainstGravity.RecRoom/, install the APK with SideQuest, then launch from Library > Unknown Sources.",
};

export default function Page() {
  const [windowsHref, setWindowsHref] = useState(WINDOWS_DOWNLOAD);
  useEffect(() => { let c=false; resolveLatestWindowsDownload().then(r=>{if(!c) setWindowsHref(r.url)}); return ()=>{c=true}; }, []);
  return (
    <main
      style={{
        minHeight: "100dvh",
        background:
          "radial-gradient(1100px 600px at 80% -10%,rgba(29,155,240,.28),transparent 60%),radial-gradient(900px 500px at -10% 110%,rgba(29,155,240,.16),transparent 60%),#050b14",
        color: "#e7f3fe",
        fontFamily: "system-ui,sans-serif",
        padding: "56px 20px 72px",
        boxSizing: "border-box",
      }}
    >
      <div style={{ maxWidth: 980, margin: "0 auto" }}>
        <p
          style={{
            color: "#5db9f5",
            fontWeight: 800,
            letterSpacing: ".16em",
            textTransform: "uppercase",
            fontSize: 13,
            margin: "0 0 10px",
          }}
        >
          Flux Rec
        </p>
        <h1 style={{ fontSize: "clamp(36px,6vw,56px)", lineHeight: 1.05, margin: "0 0 14px", fontWeight: 900 }}>
          Download <span style={{ color: "#1d9bf0" }}>Flux Rec</span>
        </h1>
        <p style={{ color: "#b9d6ee", fontSize: 18, lineHeight: 1.55, maxWidth: 640, margin: "0 0 36px" }}>
          Pick your platform. Every button downloads that platform&apos;s file —
          Windows gets the launcher, Android the installer, iOS the IPA.
          No sign-in needed to download.
        </p>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))",
            gap: 16,
          }}
        >
          {PLATFORM_DOWNLOADS.map((p) => (
            <section
              key={p.id}
              aria-label={`Download Flux Rec for ${p.label}`}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 10,
                padding: 22,
                borderRadius: 20,
                border: "1px solid rgba(125,190,245,.3)",
                background: "linear-gradient(160deg,rgba(18,52,88,.85),rgba(6,18,34,.92))",
                boxShadow: "0 24px 50px rgba(0,0,0,.45)",
              }}
            >
              <h2 style={{ fontSize: 24, margin: 0 }}>{p.label}</h2>
              <p style={{ color: "#5db9f5", fontWeight: 700, fontSize: 13, margin: 0 }}>{p.detail}</p>
              <p style={{ color: "#b9d6ee", lineHeight: 1.6, fontSize: 14.5, margin: 0, flex: 1, overflowWrap: "anywhere" }}>
                {NOTES[p.id]}
              </p>
              <a
                href={p.id === "windows" ? windowsHref : p.href}
                style={{
                  display: "inline-block",
                  textAlign: "center",
                  padding: "13px 20px",
                  borderRadius: 14,
                  background: "linear-gradient(180deg,#2ea9f7,#1283d6)",
                  color: "#fff",
                  fontWeight: 800,
                  textDecoration: "none",
                  boxShadow: "0 10px 28px rgba(29,155,240,.35)",
                }}
              >
                Download for {p.label}
              </a>
            </section>
          ))}
        </div>

        <p style={{ marginTop: 36, color: "#7fa8c9", fontSize: 14 }}>
          <Link href="/help/" style={{ color: "#5db9f5" }}>Help</Link> ·{" "}
          <Link href="/support/" style={{ color: "#5db9f5" }}>Support</Link> ·{" "}
          <Link href="/conduct/" style={{ color: "#5db9f5" }}>Code of Conduct</Link> ·{" "}
          <Link href="/" style={{ color: "#5db9f5" }}>Flux home</Link>
        </p>
      </div>
    </main>
  );
}
