"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "@/contexts/auth-context";
import { THEMES, useTheme } from "@/contexts/theme-context";
import type { ThemeMode } from "@/types";

/**
 * Applies the signed-in profile's saved background (settings.theme)
 * once per account, so a Light/Dim/Lights-out choice follows the user
 * across devices. Local picks after that win for the session; the
 * display settings page writes them back to the profile.
 */
export function ThemeProfileSync() {
  const { user, profile } = useAuth();
  const { theme, setTheme } = useTheme();
  const appliedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!user || !profile) return;
    if (appliedFor.current === user.uid) return;
    const saved = profile.settings?.theme as ThemeMode | undefined;
    appliedFor.current = user.uid;
    if (saved && (THEMES as string[]).includes(saved) && saved !== theme) {
      setTheme(saved);
    }
    // theme intentionally excluded: only the first profile load applies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, profile, setTheme]);

  return null;
}
