"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/contexts/auth-context";
import {
  hasOnboardingPending,
  hasStickyOnboardingComplete,
  markStickyOnboardingComplete,
} from "@/lib/onboarding-state";
import { LoadingScreen } from "@/components/shared/loading-screen";
import { RecNetShell } from "@/components/layout/recnet-shell";
import { SectionSidebarLayout } from "@/components/layout/section-sidebar";
import { IncomingCallBanner } from "@/components/messages/incoming-call-banner";
import { RouteProgress } from "@/components/layout/route-progress";

// Info pages are readable with NO login (in-game Support "More Info" lands
// on /creators). Rec.net-style public browsing pages (rooms, room, photo,
// events, news, shop) are also readable signed out, matching
// recroom.network; their data sources are public-read and every write
// action prompts sign-in. Only these exact paths are public; admin,
// profile, messages, settings and every other (main) route stay gated.
const PUBLIC_INFO_PATHS = new Set([
  "/creators",
  "/creator",
  "/moderators",
  "/moderator",
  "/reporting",
  "/report",
  "/code-of-conduct",
  "/conduct",
  "/support",
  "/help",
  "/appeal",
  "/games/licenses",
  "/rooms",
  "/room",
  "/clubs",
  "/club",
  "/photo",
  "/events",
  "/event",
  "/news",
  "/shop",
  "/home",
  "/profile",
]);

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, profile, loading, refreshProfile, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [stickyResolved, setStickyResolved] = useState(false);
  const [stickyComplete, setStickyComplete] = useState(false);
  const routePath = pathname?.replace(/\/+$/, "") || "/";
  const isPublicLiveViewer =
    routePath === "/live/view" || routePath.endsWith("/live/view");
  const isPublicInfo = PUBLIC_INFO_PATHS.has(routePath);
  const isCall = pathname?.startsWith("/messages/call");
  const isArcade = pathname?.startsWith("/games/arcade");
  const isStudio = routePath === "/studio" || routePath === "/studio/play";
  const isLiveRoom = pathname?.startsWith("/live/create") || isPublicLiveViewer;
  const isImmersive = isCall || isLiveRoom || isArcade;
  const profileCompleted = Boolean(
    profile &&
      (profile.onboardingComplete || String(profile.username || "").trim()),
  );

  useEffect(() => {
    if (!user) {
      setStickyComplete(false);
      setStickyResolved(true);
      return;
    }
    if (profileCompleted) markStickyOnboardingComplete(user.uid);
    setStickyComplete(
      profileCompleted || hasStickyOnboardingComplete(user.uid),
    );
    setStickyResolved(true);
  }, [user, profileCompleted]);

  const needsOnboarding = Boolean(
    stickyResolved &&
      profile &&
      hasOnboardingPending(user?.uid || "") &&
      !stickyComplete &&
      !profile.onboardingComplete &&
      !String(profile.username || "").trim(),
  );

  useEffect(() => {
    if (loading || !stickyResolved || isPublicLiveViewer || isPublicInfo)
      return;
    if (!user) {
      const returnTo = `${window.location.pathname}${window.location.search}`;
      router.replace(`/login?next=${encodeURIComponent(returnTo)}`);
    }
    else if (needsOnboarding) {
      const returnTo = `${window.location.pathname}${window.location.search}`;
      router.replace(`/onboarding?next=${encodeURIComponent(returnTo)}`);
    }
  }, [
    user,
    needsOnboarding,
    loading,
    stickyResolved,
    router,
    isPublicLiveViewer,
    isPublicInfo,
  ]);

  // Signed-out (or profile failed to load) on an info page: render the
  // page in a plain public shell instead of bouncing to /login.
  if (isPublicInfo && !profile && (!user || !loading)) {
    return (
      <RecNetShell>
        <RouteProgress />
        <SectionSidebarLayout>{children}</SectionSidebarLayout>
      </RecNetShell>
    );
  }

  if (isPublicLiveViewer) {
    return (
      <div className="flux-media-workspace h-[100dvh] w-full overflow-hidden bg-black">
        {children}
      </div>
    );
  }

  // Paint the shell from the cached profile snapshot while Firebase auth
  // confirms in the background — refresh must not be a full-screen spinner
  // for a signed-in user. The effect above still redirects if auth
  // resolves signed-out.
  const hasSnapshot = Boolean(profile?.username);
  if ((loading || !stickyResolved) && !hasSnapshot)
    return <LoadingScreen label="Loading Flux" />;
  if (!user && !loading && !hasSnapshot)
    return <LoadingScreen label="Opening sign in" />;

  if (!profile) {
    return (
      <div
        className="grid min-h-[100dvh] place-items-center px-5"
        style={{ background: "var(--xx-bg)" }}
      >
        <div
          className="w-full max-w-sm rounded-2xl p-7 text-center"
          style={{ border: "1px solid var(--xx-line)" }}
        >
          <h1 className="text-xl font-black">
            We couldn&apos;t load your profile
          </h1>
          <p
            className="mt-2 text-sm leading-6"
            style={{ color: "var(--xx-gray)" }}
          >
            Your session is safe. Retry the connection, or return to sign in.
          </p>
          <button
            onClick={() => void refreshProfile()}
            className="xxbtn xxbtn-blue mt-5 h-11 w-full"
          >
            Try again
          </button>
          <button
            onClick={() => void signOut()}
            className="mt-2 h-10 w-full rounded-full text-sm font-semibold"
            style={{ color: "var(--xx-gray)" }}
          >
            Return to sign in
          </button>
        </div>
      </div>
    );
  }

  if (needsOnboarding && !isPublicInfo) return <LoadingScreen label="Continuing setup" />;

  if (isStudio)
    return (
      <div className="flux-studio-workspace h-[100dvh] w-full overflow-hidden bg-black">
        <RouteProgress />
        <IncomingCallBanner />
        {children}
      </div>
    );
  if (isImmersive)
    return (
      <div
        className="flux-special-workspace h-[100dvh] w-full overflow-auto bg-background"
        data-workspace={routePath.split("/")[1]}
      >
        <RouteProgress />
        <IncomingCallBanner />
        {children}
      </div>
    );

  return (
    <RecNetShell>
      <RouteProgress />
      <IncomingCallBanner />
      <SectionSidebarLayout>{children}</SectionSidebarLayout>
    </RecNetShell>
  );
}
