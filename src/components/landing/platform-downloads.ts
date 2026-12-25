/**
 * Per-platform Flux Rec downloads. Each platform has its own release in
 * riporipoteam-ctrl/rrflux - never resolve these from releases/latest,
 * which can point at another platform's release (it pointed at the iOS
 * IPA, so the Windows button downloaded an .ipa).
 */
export const WINDOWS_DOWNLOAD =
  "https://github.com/riporipoteam-ctrl/rrflux/releases/download/ripo-team-launcher-v1.1.33/FluxRec-Setup.exe";

export const ITCH_DOWNLOAD = "https://ripoteamdev.itch.io/flux-rec-launcher";
/* Launch unlock: 20 Dec 2026 12:00 Europe/Sarajevo (CET, UTC+1).
   Exact time is never displayed on the site before launch. */
export const LAUNCH_UNLOCK_AT = Date.parse("2026-12-20T12:00:00+01:00");

export const PLATFORM_DOWNLOADS = [
  {
    id: "windows",
    label: "Windows",
    detail: "Launcher (.exe)",
    href: WINDOWS_DOWNLOAD,
  },
  {
    id: "ios",
    label: "iOS",
    detail: "Sideloadly (.ipa)",
    href: "https://github.com/riporipoteam-ctrl/rrflux/releases/download/fluxrec-ios-v1/FluxRec-iOS-2026032301.ipa",
  },
  {
    id: "android",
    label: "Android",
    detail: "APK (.apk)",
    href: "https://github.com/riporipoteam-ctrl/rrflux/releases/download/flux-rec-android-v1.1.90/FluxRec-Android.apk",
  },
  {
    id: "quest",
    label: "Quest",
    detail: "Beta APK + OBB",
    href: "https://github.com/riporipoteam-ctrl/rrflux/releases/tag/fluxrec-quest-v1",
  },
] as const;

type LauncherAsset = {
  name?: unknown;
  browser_download_url?: unknown;
  size?: unknown;
};

type LauncherRelease = {
  tag_name?: unknown;
  assets?: unknown;
};

/** Resolve newest Windows launcher release; fallback is WINDOWS_DOWNLOAD. */
export async function resolveLatestWindowsDownload(): Promise<{
  version: string;
  url: string;
  sizeMb: string | null;
}> {
  const fallback = { version: "v1.1.33", url: WINDOWS_DOWNLOAD, sizeMb: null };
  try {
    const r = await fetch(
      "https://api.github.com/repos/riporipoteam-ctrl/rrflux/releases?per_page=30",
      { cache: "no-store", headers: { Accept: "application/vnd.github+json" } },
    );
    if (!r.ok) return fallback;
    const data: unknown = await r.json();
    if (!Array.isArray(data)) return fallback;
    for (const raw of data) {
      const rel = raw as LauncherRelease;
      const tag = typeof rel?.tag_name === "string" ? rel.tag_name : "";
      if (!/^ripo-team-launcher-v/i.test(tag)) continue;
      const assets: LauncherAsset[] = Array.isArray(rel?.assets)
        ? (rel.assets as LauncherAsset[])
        : [];
      const exe = assets.find((a) => {
        const name = typeof a?.name === "string" ? a.name : "";
        const url =
          typeof a?.browser_download_url === "string"
            ? a.browser_download_url
            : "";
        return /^FluxRec-Setup\.exe$/i.test(name) && /\.exe($|\?)/i.test(url);
      });
      if (!exe || typeof exe.browser_download_url !== "string") continue;
      const size = typeof exe.size === "number" ? exe.size : 0;
      return {
        version: tag.replace(/^.*?-v/i, "v") || tag,
        url: exe.browser_download_url,
        sizeMb: size ? `${(size / 1024 / 1024).toFixed(1)} MB` : null,
      };
    }
  } catch {
    // network/API failure: keep the pinned v1.1.33 download
  }
  return fallback;
}
