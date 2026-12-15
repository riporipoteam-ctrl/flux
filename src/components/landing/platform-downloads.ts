/**
 * Per-platform Flux Rec downloads. Each platform has its own release in
 * riporipoteam-ctrl/rrflux — never resolve these from releases/latest,
 * which can point at another platform's release (it pointed at the iOS
 * IPA, so the Windows button downloaded an .ipa).
 */
export const WINDOWS_DOWNLOAD =
  "https://github.com/riporipoteam-ctrl/rrflux/releases/download/ripo-team-launcher-v1.1.20/FluxRec-Setup.exe";

export const PLATFORM_DOWNLOADS = [
  {
    id: "windows",
    label: "Windows",
    detail: "Launcher (.exe)",
    href: WINDOWS_DOWNLOAD,
  },
  {
    id: "android",
    label: "Android",
    detail: "One-tap installer (.apk)",
    href: "https://github.com/riporipoteam-ctrl/rrflux/releases/download/fluxrec-android-installer/FluxRec-Installer.apk",
  },
  {
    id: "ios",
    label: "iOS",
    detail: "Sideloadly (.ipa)",
    href: "https://github.com/riporipoteam-ctrl/rrflux/releases/download/fluxrec-ios-v1/FluxRec-iOS-2026032301.ipa",
  },
  {
    id: "quest",
    label: "Quest",
    detail: "Beta APK + OBB",
    href: "https://github.com/riporipoteam-ctrl/rrflux/releases/tag/fluxrec-quest-v1",
  },
] as const;
