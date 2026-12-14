import Link from "next/link";
export default function Page() {
  return (
    <main style={{maxWidth:760,margin:"0 auto",padding:"48px 24px",color:"#e7e9ea",fontFamily:"system-ui,sans-serif"}}>
      <h1 style={{fontSize:36,marginBottom:8}}>Download Flux Rec</h1>
      <p style={{color:"#8b98a5",marginBottom:24}}>Get the Flux Rec launcher — no sign-in needed.</p>
      <p style={{lineHeight:1.7}}>Download the latest Flux Rec launcher for Windows. It auto-updates with each release.</p>
      <Link href="/api/launcher/latest/" style={{display:"inline-block",marginTop:24,padding:"14px 28px",borderRadius:999,background:"#1d9bf0",color:"#fff",fontWeight:700,textDecoration:"none"}}>Download launcher</Link>
      <h2 style={{fontSize:24,marginTop:40}}>Android</h2>
      <p style={{lineHeight:1.7}}>Install the Flux Rec app, tap Play once: it downloads and installs the game (1.4 GB), connects to Flux Rec servers, and launches. Allow the install + connection prompts on first run.</p>
      <a href="https://github.com/riporipoteam-ctrl/rrflux/releases/download/fluxrec-android-installer/FluxRec-Installer.apk" style={{display:"inline-block",marginTop:16,padding:"14px 28px",borderRadius:999,background:"#1d9bf0",color:"#fff",fontWeight:700,textDecoration:"none"}}>Install on Android (one tap)</a>
      <h2 style={{fontSize:24,marginTop:40}}>iOS</h2>
      <p style={{lineHeight:1.7}}>Flux Rec iOS IPA for Sideloadly (sign with your Apple ID, 7-day refresh).</p>
      <a href="https://github.com/riporipoteam-ctrl/rrflux/releases/download/fluxrec-ios-v1/FluxRec-iOS-2026032301.ipa" style={{display:"inline-block",marginTop:16,padding:"14px 28px",borderRadius:999,background:"#1d9bf0",color:"#fff",fontWeight:700,textDecoration:"none"}}>Download iOS IPA</a>
      <p style={{marginTop:32}}><Link href="/help/" style={{color:"#1d9bf0"}}>Help</Link> · <Link href="/support/" style={{color:"#1d9bf0"}}>Support</Link> · <Link href="/conduct/" style={{color:"#1d9bf0"}}>Code of Conduct</Link> · <Link href="/" style={{color:"#1d9bf0"}}>Flux home</Link></p>
    </main>
  );
}
