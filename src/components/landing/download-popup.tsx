"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FLUXREC_MARK_DATA_URL } from "@/components/shared/fluxrec-mark";

/**
 * Entry popup inviting Flux social visitors to download Flux Rec.
 * Shows once shortly after entry, then stays away for 7 days after any
 * dismissal (X, "Later", backdrop, Escape, or tapping Download).
 * Never shows on the download page itself or on auth/admin screens.
 */
const STORAGE_KEY = "flux-download-popup-dismissed-at";
const SESSION_KEY = "flux-download-popup-shown-session";
const DISMISS_MS = 7 * 24 * 60 * 60 * 1000;
const HIDDEN_PREFIXES = ["/download", "/login", "/signup", "/onboarding", "/admin", "/creators", "/creator", "/moderators", "/moderator", "/reporting", "/report", "/code-of-conduct", "/conduct", "/support", "/help", "/appeal"];
const HIDDEN_EXACT = new Set(["/"]);

export function DownloadPopup() {
  const pathname = usePathname() || "/";
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (HIDDEN_EXACT.has(pathname) || HIDDEN_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return;
    try {
      const dismissedAt = Number(localStorage.getItem(STORAGE_KEY) || 0);
      if (dismissedAt && Date.now() - dismissedAt < DISMISS_MS) return;
      if (sessionStorage.getItem(SESSION_KEY)) return;
    } catch {
      /* storage unavailable: still show once this session */
    }
    const t = setTimeout(() => {
      try {
        sessionStorage.setItem(SESSION_KEY, "1");
      } catch {
        /* ignore */
      }
      setOpen(true);
    }, 1200);
    return () => clearTimeout(t);
    // Only evaluate on first entry, not on every in-app navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function dismiss() {
    try {
      localStorage.setItem(STORAGE_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
    setOpen(false);
  }

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Download Flux Rec"
      onClick={dismiss}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 300,
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        padding: "16px 16px calc(16px + env(safe-area-inset-bottom))",
        background: "rgba(3, 12, 24, 0.14)",
        backdropFilter: "blur(1px)",
        WebkitBackdropFilter: "blur(1px)",
        animation: "fluxPopupFade .25s ease both",
      }}
    >
      <style>{`
        @keyframes fluxPopupFade{from{opacity:0}to{opacity:1}}
        @keyframes fluxPopupUp{from{opacity:0;transform:translateY(26px) scale(.98)}to{opacity:1;transform:none}}
        @media(min-width:640px){.flux-download-popup{align-self:center}}
      `}</style>
      <div
        className="flux-download-popup"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "relative",
          width: "100%",
          maxWidth: 420,
          boxSizing: "border-box",
          borderRadius: 24,
          padding: "26px 24px 22px",
          textAlign: "center",
          color: "#eaf5ff",
          background:
            "radial-gradient(420px 220px at 50% -60px, rgba(29,155,240,.38), transparent 65%), linear-gradient(165deg,rgba(13,44,79,.62),rgba(7,24,46,.55) 70%)",
          backdropFilter: "blur(16px) saturate(1.5)",
          WebkitBackdropFilter: "blur(16px) saturate(1.5)",
          border: "1px solid rgba(147,197,245,.65)",
          boxShadow: "0 24px 60px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.25), 0 0 0 1px rgba(29,155,240,.15)",
          textShadow: "0 1px 8px rgba(3,12,24,.45)",
          animation: "fluxPopupUp .35s cubic-bezier(.2,.9,.25,1.15) both",
        }}
      >
        <button
          type="button"
          aria-label="Dismiss"
          onClick={dismiss}
          style={{
            position: "absolute",
            top: 10,
            right: 10,
            width: 36,
            height: 36,
            borderRadius: "50%",
            border: "1px solid rgba(147,197,245,.4)",
            background: "rgba(10,30,54,.4)",
            color: "#cfeaff",
            fontSize: 17,
            lineHeight: 1,
            cursor: "pointer",
          }}
        >
          ✕
        </button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={FLUXREC_MARK_DATA_URL}
          alt="Flux Rec"
          width={76}
          height={76}
          style={{
            display: "block",
            margin: "2px auto 14px",
            borderRadius: 20,
            boxShadow: "0 10px 28px rgba(29,155,240,.45)",
          }}
        />
        <h2 style={{ margin: "0 0 8px", fontSize: 24, fontWeight: 900, lineHeight: 1.15 }}>
          Play Flux Rec
        </h2>
        <p style={{ margin: "0 auto 20px", maxWidth: "30ch", fontSize: 15.5, lineHeight: 1.5, color: "#b9d9f4" }}>
          If you want to play Flux Rec you can download it here — it&apos;s free and OUT NOW.
        </p>
        <Link
          href="/download/"
          onClick={dismiss}
          style={{
            display: "block",
            padding: "14px 20px",
            borderRadius: 999,
            background: "linear-gradient(180deg,#2ea9f7,#1283d6)",
            color: "#fff",
            fontWeight: 900,
            fontSize: 17,
            textDecoration: "none",
            boxShadow: "0 12px 30px rgba(29,155,240,.45)",
          }}
        >
          Download Flux Rec
        </Link>
        <button
          type="button"
          onClick={dismiss}
          style={{
            marginTop: 10,
            padding: "8px 16px",
            border: 0,
            background: "transparent",
            color: "#93c5f5",
            fontWeight: 700,
            fontSize: 14.5,
            cursor: "pointer",
          }}
        >
          Later
        </button>
      </div>
    </div>
  );
}
