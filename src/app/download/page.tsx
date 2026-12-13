import Link from "next/link";

const BUTTON = { display: "inline-block", marginTop: 16, padding: "14px 28px", borderRadius: 999, background: "#1d9bf0", color: "#fff", fontWeight: 700, textDecoration: "none" } as const;

export default function Page() {
  return (
    <main style={{maxWidth:760,margin:"0 auto",padding:"48px 24px",color:"#e7e9ea",fontFamily:"system-ui,sans-serif"}}>
      <h1 style={{fontSize:36,marginBottom:8}}>Download Flux Rec</h1>
      <p style={{color:"#8b98a5",marginBottom:24}}>No sign-in needed.</p>
      <p style={{lineHeight:1.7}}>Download the latest Flux Rec launcher for Windows. It auto-updates with each release.</p>
      <Link href="/api/launcher/latest/" style={{...BUTTON,marginTop:24}}>Download launcher</Link>
      <h2 style={{fontSize:24,marginTop:40}}>Android</h2>
      <p role="status" style={{lineHeight:1.7}}>The Android test download is temporarily unavailable: the package has been reported not to install. Please keep any APK you already downloaded; do not download it again while we investigate.</p>
      <h2 style={{fontSize:24,marginTop:40}}>iOS</h2>
      <p style={{lineHeight:1.7}}>Flux Rec iOS IPA for Sideloadly (sign with your Apple ID, 7-day refresh).</p>
      <a href="https://github.com/riporipoteam-ctrl/rrflux/releases/download/fluxrec-ios-v1/FluxRec-iOS-2026032301.ipa" style={BUTTON}>Download iOS IPA</a>
      <p style={{marginTop:32}}><Link href="/help/" style={{color:"#1d9bf0"}}>Help</Link> · <Link href="/support/" style={{color:"#1d9bf0"}}>Support</Link> · <Link href="/conduct/" style={{color:"#1d9bf0"}}>Code of Conduct</Link> · <Link href="/" style={{color:"#1d9bf0"}}>Flux home</Link></p>
    </main>
  );
}
