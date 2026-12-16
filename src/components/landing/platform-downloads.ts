/**
 * Per-platform Flux Rec downloads. Each platform has its own release in
 * riporipoteam-ctrl/rrflux — never resolve these from releases/latest,
 * which can point at another platform's release (it pointed at the iOS
 * IPA, so the Windows button downloaded an .ipa).
 */
export const WINDOWS_DOWNLOAD =
  "https://github.com/riporipoteam-ctrl/rrflux/releases/download/ripo-team-launcher-v1.1.27/FluxRec-Setup.exe";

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

/** Resolve newest Windows launcher release; fallback is WINDOWS_DOWNLOAD. */
export async function resolveLatestWindowsDownload(): Promise<{version:string;url:string;sizeMb:string|null}> {
  const fallback={version:"v1.1.27",url:WINDOWS_DOWNLOAD,sizeMb:null};
  try{
    const r=await fetch("https://api.github.com/repos/riporipoteam-ctrl/rrflux/releases?per_page=30",{headers:{Accept:"application/vnd.github+json"}});
    if(!r.ok) return fallback;
    const releases=await r.json();
    if(!Array.isArray(releases)) return fallback;
    for(const rel of releases){
      const tag=String(rel?.tag_name??"");
      if(!/^ripo-team-launcher-v/i.test(tag)) continue;
      const assets=Array.isArray(rel?.assets)?rel.assets:[];
      const exe=assets.find((a:any)=>/^FluxRec-Setup\.exe$/i.test(a.name));
      if(!exe||!/\.exe($|\?)/i.test(exe.browser_download_url)) continue;
      return {version:tag.replace(/^.*?-v/,"v")||tag,url:exe.browser_download_url,sizeMb:exe.size?`${(exe.size/1024/1024).toFixed(1)} MB`:null};
    }
  }catch{}
  return fallback;
}
