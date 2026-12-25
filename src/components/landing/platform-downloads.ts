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

type ReleaseAsset = {
  name?: string;
  browser_download_url?: string;
};

type Release = {
  assets?: ReleaseAsset[];
};

/**
 * The launcher installer from the newest GitHub release that ships one.
 * Older releases only carry the game client zip, so releases are scanned
 * newest-first for a FluxRec-Setup.exe asset. Returns null on any failure
 * so callers can keep the pinned fallback above.
 */
export async function resolveLatestWindowsDownload(): Promise<string | null> {
  try {
    const response = await fetch(
      "https://api.github.com/repos/riporipoteam-ctrl/rrflux/releases?per_page=20",
      { headers: { Accept: "application/vnd.github+json" } },
    );
    if (!response.ok) {
      return null;
    }
    const releases = (await response.json()) as Release[];
    for (const release of releases) {
      for (const asset of release.assets ?? []) {
        if (
          asset.name?.toLowerCase() === "fluxrec-setup.exe" &&
          asset.browser_download_url
        ) {
          return asset.browser_download_url;
        }
      }
    }
  } catch {
    /* offline or rate-limited - the pinned fallback stays */
  }
  return null;
}
