"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ThemeMode } from "@/types";

interface ThemeContextValue {
  theme: ThemeMode;
  /** `system` collapsed to the background actually on screen. */
  resolved: "light" | "dim" | "dark";
  setTheme: (theme: ThemeMode) => void;
  toggleDark: (enabled: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

// v3: light by default, automatic follows device. Old key forced dark, so it is ignored.
export const THEME_KEY = "flux-theme-v3";

export const THEMES: ThemeMode[] = ["light", "dim", "dark", "system"];

function isTheme(value: unknown): value is ThemeMode {
  return typeof value === "string" && (THEMES as string[]).includes(value);
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>("system");
  const [resolved, setResolved] = useState<"light" | "dim" | "dark">("light");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const storedTheme = localStorage.getItem(THEME_KEY);
    setThemeState(isTheme(storedTheme) ? storedTheme : "system");
    // Accent is locked to Flux blue; drop any stored colour choice.
    localStorage.removeItem("flux-accent-v1");
    document.documentElement.dataset.accent = "blue";
  }, []);

  useEffect(() => {
    if (!mounted) return;

    const apply = (mode: ThemeMode) => {
      const next: "light" | "dim" | "dark" =
        mode === "system"
          ? window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light"
          : mode;

      setResolved(next);
      const root = document.documentElement;
      root.classList.remove("light", "dim", "dark");
      root.classList.add(next);
      // Dim is a dark theme for Tailwind dark: utilities; the dim token
      // layer (imported after dark) still paints its own surfaces.
      if (next === "dim") root.classList.add("dark");
      root.dataset.accent = "blue";
      // Prevent the OS preference from fighting an explicit choice.
      root.style.colorScheme = next === "light" ? "light" : "dark";
      const chromeColor =
        next === "light" ? "#ffffff" : next === "dim" ? "#15202b" : "#1d1d1d";
      document
        .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
        .forEach((meta) => {
          meta.content = chromeColor;
        });
    };

    apply(theme);
    localStorage.setItem(THEME_KEY, theme);

    if (theme === "system") {
      const query = window.matchMedia("(prefers-color-scheme: dark)");
      const handler = () => apply("system");
      query.addEventListener("change", handler);
      return () => query.removeEventListener("change", handler);
    }
  }, [theme, mounted]);

  const setTheme = useCallback((next: ThemeMode) => setThemeState(next), []);
  const toggleDark = useCallback((enabled: boolean) => {
    setThemeState(enabled ? "dark" : "light");
  }, []);

  const value = useMemo(
    () => ({ theme, resolved, setTheme, toggleDark }),
    [theme, resolved, setTheme, toggleDark],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
