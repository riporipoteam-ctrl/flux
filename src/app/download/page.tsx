"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const MIRROR = "https://huggingface.co";
const REPO = "riponoob/rrflux-game";
const ANDROID_FOLDER = "mobile/android-test/49156493478";
const ANDROID_FILE = "FluxRec-Android-2026032301-test.apk";
const BUTTON = { display: "inline-block", marginTop: 16, padding: "14px 28px", borderRadius: 999, background: "#1d9bf0", color: "#fff", fontWeight: 700, textDecoration: "none" } as const;

type AndroidFile = { type: "file"; path: string; size: number; lfs?: { oid?: string } };

export default function Page() {
  const [android, setAndroid] = useState<AndroidFile | null>(null);
  const [checking, setChecking] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    async function checkAndroid() {
      try {
        const response = await fetch(`${MIRROR}/api/datasets/${REPO}/tree/main/${ANDROID_FOLDER}`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) return;
        const files: AndroidFile[] = await response.json();
        const file = files.find(item => item.type === "file" && item.path === `${ANDROID_FOLDER}/${ANDROID_FILE}` && item.size > 0);
        if (file && !controller.signal.aborted) setAndroid(file);
      } catch {
        // Do not display a download link if the mirror can't confirm the file.
      } finally {
        window.clearTimeout(timer);
        setChecking(false);
      }
    }
    void checkAndroid();
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [attempt]);

  return (
    <main style={{maxWidth:760,margin:"0 auto",padding:"48px 24px",color:"#e7e9ea",fontFamily:"system-ui,sans-serif"}}>
      <h1 style={{fontSize:36,marginBottom:8}}>Download Flux Rec</h1>
      <p style={{color:"#8b98a5",marginBottom:24}}>No sign-in needed.</p>
      <p style={{lineHeight:1.7}}>Download the latest Flux Rec launcher for Windows. It auto-updates with each release.</p>
      <Link href="/api/launcher/latest/" style={{...BUTTON,marginTop:24}}>Download launcher</Link>
      <h2 style={{fontSize:24,marginTop:40}}>Android</h2>
      <p style={{lineHeight:1.7}}>One standalone APK for ARM64 phones. This is a test build: installation and first launch haven’t been verified on a phone.</p>
      {android ? (
        <>
          <a href={`${MIRROR}/datasets/${REPO}/resolve/main/${ANDROID_FOLDER}/${ANDROID_FILE}?download=true`} style={BUTTON}>Download Android test APK ({(android.size / 1e9).toFixed(2)} GB)</a>
          <p style={{lineHeight:1.7}}>If Android reports a signing conflict, this test build needs a clean install. Uninstalling an existing app with the same package name can delete its local data.</p>
          {android.lfs?.oid && <p style={{overflowWrap:"anywhere"}}>SHA-256: <code>{android.lfs.oid}</code></p>}
        </>
      ) : (
        <>
          <p role="status">{checking ? "Checking the Android test download…" : "The Android test APK isn’t available yet."}</p>
          {!checking && <button type="button" onClick={() => { setChecking(true); setAttempt(value => value + 1); }}>Check again</button>}
        </>
      )}
      <h2 style={{fontSize:24,marginTop:40}}>iOS</h2>
      <p style={{lineHeight:1.7}}>Flux Rec iOS IPA for Sideloadly (sign with your Apple ID, 7-day refresh).</p>
      <a href="https://github.com/riporipoteam-ctrl/rrflux/releases/download/fluxrec-ios-v1/FluxRec-iOS-2026032301.ipa" style={BUTTON}>Download iOS IPA</a>
      <p style={{marginTop:32}}><Link href="/help/" style={{color:"#1d9bf0"}}>Help</Link> · <Link href="/support/" style={{color:"#1d9bf0"}}>Support</Link> · <Link href="/conduct/" style={{color:"#1d9bf0"}}>Code of Conduct</Link> · <Link href="/" style={{color:"#1d9bf0"}}>Flux home</Link></p>
    </main>
  );
}
