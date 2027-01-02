import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import { AuthProvider } from "@/contexts/auth-context";
import { ThemeProvider } from "@/contexts/theme-context";
import { MobileBoot } from "@/components/providers/mobile-boot";
import { ThemeProfileSync } from "@/components/providers/theme-profile-sync";
import { RouteMotion } from "@/components/providers/route-motion";
import { DownloadPopup } from "@/components/landing/download-popup";
import { FluxDegradedBanner } from "@/components/shared/flux-degraded-banner";
import "./globals.css";
import "@/styles/editor-surfaces.css";
import "@/styles/flux-engine.css";
import "@/styles/flux-v11.css";
import "@/styles/flux-v11-deep.css";
import "@/styles/flux-v11-posts.css";
import "@/styles/flux-v11-visible.css";
import "@/styles/flux-v12-rebuild.css";
import "@/styles/flux-v13-redesign.css";
import "@/styles/flux-motion.css";
import "@/styles/flux-x.css";
import "@/styles/flux-platform.css";
import "@/styles/flux-social-navigation.css";
import "@/styles/flux-rec-blue.css";
import "@/styles/flux-v14-redesign.css";
import "@/styles/flux-v15-redesign.css";
import "@/styles/flux-v16-clean.css";

import "@/styles/flux-v26-social.css";
import "@/styles/flux-v27-social.css";
import "@/styles/flux-v28-clean.css";
/* Download page only: every selector is scoped to .flux-dl, so the
   posts/social UI stays on the v16 look above, untouched. */
import "@/styles/flux-download-rockstar.css";
/* RecNet-style social shell (slice 1): final layer, scoped under .rn-shell. */
import "@/styles/flux-recnet.css";
import "@/styles/flux-recnet-final.css";
/* Lane C: global Flux blue, section sidebar, internal-page quality. */
import "@/styles/flux-recnet-admin.css";
/* Lane H phone fix + mobile drawer: phone only. */
import "@/styles/flux-recnet-phone.css";
/* Lane J: account sidebar/drawer (one implementation, no chip grid). */
import "@/styles/flux-recnet-sidebar.css";
/* Lane J: room page phone layout fixes. */
import "@/styles/flux-recnet-room-phone.css";
/* Lane N: clean post cards, notifications, single type bars, download. */
import "@/styles/flux-recnet-clean.css";
/* Lane I: Light / Dim / Lights-out token themes, imported last. */
import "@/styles/flux-recnet-theme.css";
/* Feed posts: exact rec.net photo-first card, imported last. */
import "@/styles/flux-recnet-feed.css";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
const release = process.env.NEXT_PUBLIC_RELEASE_SHA || "local";

export const metadata: Metadata = {
  title: "Flux — Social, Create, Flux Rec",
  description:
    "Flux is the social network by Ripo Team — connect, create, share, and explore Flux Rec rooms and photos from mobile, tablet or PC.",
  applicationName: "Flux",
  authors: [{ name: "Ripo Team" }],
  manifest: `${basePath}/manifest.webmanifest?v=flux-identity-2026`,
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Flux" },
  icons: {
    icon: [
      {
        url: `${basePath}/favicon.ico?v=flux-identity-2026`,
        type: "image/x-icon",
        sizes: "16x16 32x32 48x48 64x64",
      },
      {
        url: `${basePath}/icons/flux-192.png?v=flux-identity-2026`,
        type: "image/png",
        sizes: "192x192",
      },
    ],
    shortcut: [
      {
        url: `${basePath}/icons/flux-192.png?v=flux-identity-2026`,
        type: "image/png",
        sizes: "192x192",
      },
    ],
    apple: [
      {
        url: `${basePath}/apple-touch-icon.png?v=flux-identity-2026`,
        type: "image/png",
        sizes: "180x180",
      },
    ],
  },
  other: {
    "mobile-web-app-capable": "yes",
    "flux-release": release,
    "flux-ui": "identity-2026",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#1d1d1d" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className="light"
      data-accent="blue"
      data-flux-ui="x5"
      data-flux-release={release.slice(0, 12)}
      suppressHydrationWarning
    >
      <head>
        <meta name="flux-compat-ui" content="x5" data-flux-ui="x5" />
        {/* rec.net type stack: Jost headings, Roboto body, Noto Sans labels */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Jost:wght@400;500;600;700&family=Noto+Sans:wght@400;600;700&family=Roboto:wght@400;500;700&display=swap"
        />
        <link rel="preconnect" href="https://img.ripo-ripoteam.workers.dev" />
        <link rel="preconnect" href="https://accounts.ripo-ripoteam.workers.dev" />
        <link rel="preconnect" href="https://firestore.googleapis.com" />
        <link rel="preconnect" href="https://firebasestorage.googleapis.com" />
        <link rel="dns-prefetch" href="https://api.ripo-ripoteam.workers.dev" />
        <link rel="dns-prefetch" href="https://rooms.ripo-ripoteam.workers.dev" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("flux-theme-v3");var r=document.documentElement;localStorage.removeItem("flux-accent-v1");r.dataset.accent="blue";if(!t){t="system"}if(t==="system"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}if(t==="light"||t==="dim"||t==="dark"){r.classList.remove("light","dim","dark");r.classList.add(t);if(t==="dim"){r.classList.add("dark")}r.style.colorScheme=t==="light"?"light":"dark"}}catch(e){}})()`,
          }}
        />
      </head>
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        <ThemeProvider>
          <AuthProvider>
            <MobileBoot />
            <ThemeProfileSync />
            <RouteMotion>{children}</RouteMotion>
            <DownloadPopup />
            <FluxDegradedBanner />
            <Toaster
              position="top-center"
              richColors
              closeButton
              toastOptions={{ className: "border border-border shadow-soft" }}
            />
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
