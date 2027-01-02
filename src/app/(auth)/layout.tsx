"use client";

import { FluxRecLogo } from "@/components/recnet/flux-rec-logo";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/auth-context";
import { LoadingScreen } from "@/components/shared/loading-screen";
import { safeInternalPath } from "@/lib/routes";

/** Shared account entry layout for the Flux platform. */
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, profile, loading } = useAuth();
  const router = useRouter();

  const onboarded = Boolean(
    profile &&
      (profile.onboardingComplete || String(profile.username || "").trim()),
  );

  useEffect(() => {
    if (loading) return;
    if (user && onboarded) {
      const next = new URLSearchParams(window.location.search).get("next");
      router.replace(safeInternalPath(next) || "/home");
    }
    else if (user && profile && !onboarded) {
      const next = safeInternalPath(
        new URLSearchParams(window.location.search).get("next"),
      );
      router.replace(next ? `/onboarding?next=${encodeURIComponent(next)}` : "/onboarding");
    }
  }, [user, profile, onboarded, loading, router]);

  if (loading) return <LoadingScreen />;
  if (user && onboarded) return <LoadingScreen />;

  return (
    <main className="xxauth flux-auth-layout">
      <section
        className="flux-auth-hero flux-identity-auth"
        aria-label="About Flux"
      >
        <FluxRecLogo size={54} />
        <div className="flux-auth-identity-art">
          <FluxRecLogo size={150} />
          <h2>
            Take a look at what is
            <br />
            happening in Flux Rec.
          </h2>
        </div>
        <p className="flux-auth-identity-footer">
          © {new Date().getFullYear()} Ripo Team
        </p>
      </section>

      <section
        className="xxauth-form-col flux-auth-panel"
        aria-label="Sign in to Flux"
      >
        <div className="xxauth-form-inner"><div className="rn-auth-brand"><FluxRecLogo size={72} /></div>{children}</div>
        <p className="xxauth-footer">
          © {new Date().getFullYear()} Flux by Ripo Team{" "}
          <span>Your conversations start here.</span>
        </p>
      </section>
    </main>
  );
}
