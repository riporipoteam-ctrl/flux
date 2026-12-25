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
