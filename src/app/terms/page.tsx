import Link from "next/link";
export default function Page() {
  return (
    <main style={{maxWidth:760,margin:"0 auto",padding:"48px 24px",color:"#e7e9ea",fontFamily:"system-ui,sans-serif"}}>
      <h1 style={{fontSize:36,marginBottom:8}}>Terms of Service</h1>
      <p style={{color:"#8b98a5",marginBottom:24}}>Flux / Flux Rec terms — no sign-in needed.</p>
      <p style={{lineHeight:1.7}}>By using Flux and Flux Rec you agree to play fair, respect other players, and follow the Code of Conduct. Accounts, tokens, Plus and room boosts are virtual items with no cash value. We may suspend accounts that cheat, harass, or abuse the service. The service is provided as-is; features may change.</p>
      <p style={{marginTop:32}}><Link href="/help/" style={{color:"#1d9bf0"}}>Help</Link> · <Link href="/support/" style={{color:"#1d9bf0"}}>Support</Link> · <Link href="/conduct/" style={{color:"#1d9bf0"}}>Code of Conduct</Link> · <Link href="/" style={{color:"#1d9bf0"}}>Flux home</Link></p>
    </main>
  );
}
