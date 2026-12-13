import Link from "next/link";
export default function Page() {
  return (
    <main style={{maxWidth:760,margin:"0 auto",padding:"48px 24px",color:"#e7e9ea",fontFamily:"system-ui,sans-serif"}}>
      <h1 style={{fontSize:36,marginBottom:8}}>Privacy Policy</h1>
      <p style={{color:"#8b98a5",marginBottom:24}}>How Flux handles your data — no sign-in needed.</p>
      <p style={{lineHeight:1.7}}>We store your account, profile, posts, photos, rooms and gameplay data needed to run Flux and Flux Rec. Photos you mark private stay private. We do not sell personal data. Contact support to request deletion of your account data.</p>
      <p style={{marginTop:32}}><Link href="/help/" style={{color:"#1d9bf0"}}>Help</Link> · <Link href="/support/" style={{color:"#1d9bf0"}}>Support</Link> · <Link href="/conduct/" style={{color:"#1d9bf0"}}>Code of Conduct</Link> · <Link href="/" style={{color:"#1d9bf0"}}>Flux home</Link></p>
    </main>
  );
}
