"use client";

import { FluxRecLogo } from "@/components/recnet/flux-rec-logo";

/** Rec.net-style loading skeleton: top bar, grey strip, hero cards,
 *  section pills, featured panel + feed cards. Dark paper, Flux blue accent. */
export function LoadingScreen({ label = "Loading Flux" }: { label?: string }) {
  return (
    <div
      className="flux-loading-screen rn-standalone"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <header className="rn-topbar">
        <span className="rn-topbar-brand">
          <FluxRecLogo size={56} />
        </span>
        <nav aria-hidden="true">
          <span>Shop</span>
          <span>Creator Hub</span>
        </nav>
      </header>
      <div className="rn-topbar-strip" aria-hidden="true" />
      <div className="rn-loading-band" aria-hidden="true">
        <div className="rn-loading-hero">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i}>
              <span className="rn-skel-media" />
              <span className="rn-skel-line" style={{ width: "55%" }} />
            </div>
          ))}
        </div>
        <div className="rn-loading-pills">
          <span />
          <span />
          <span />
        </div>
      </div>
      <div className="rn-loading-cols" aria-hidden="true">
        <aside className="rn-skel-card">
          <span className="rn-skel-line" style={{ width: "60%" }} />
          <span className="rn-skel-media" />
          <span className="rn-skel-line" style={{ width: "80%" }} />
          <span className="rn-skel-line" style={{ width: "45%" }} />
        </aside>
        <main>
          {Array.from({ length: 3 }).map((_, i) => (
            <div className="rn-skel-card" key={i}>
              <span className="rn-skel-line" style={{ width: "35%" }} />
              <span className="rn-skel-media" />
              <span className="rn-skel-line" style={{ width: "70%" }} />
            </div>
          ))}
        </main>
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
