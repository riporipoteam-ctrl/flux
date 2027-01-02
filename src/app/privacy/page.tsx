import Link from "next/link";
import { FluxRecLogo } from "@/components/recnet/flux-rec-logo";

export default function Page() {
  return (
    <main className="rn-standalone">
      <header className="rn-topbar">
        <Link className="rn-topbar-brand" href="/" aria-label="Flux Rec home">
          <FluxRecLogo size={56} />
        </Link>
        <nav aria-label="Flux Rec">
          <Link href="/shop">Shop</Link>
          <Link href="/creators">Creator Hub</Link>
        </nav>
        <div className="rn-topbar-right">
          <Link className="rn-login-pill" href="/login">Login</Link>
          <Link className="rn-download-pill" href="/download/">Download</Link>
        </div>
      </header>
      <div className="rn-topbar-strip" aria-hidden="true" />
      <div className="rn-info-main">
        <h1>Privacy Policy</h1>
        <p className="rn-info-sub">How Flux handles your data — no sign-in needed.</p>
        <p>We store your account, profile, posts, photos, rooms and gameplay data needed to run Flux and Flux Rec. Photos you mark private stay private. We do not sell personal data. Contact support to request deletion of your account data.</p>
        <p className="rn-info-foot">
          <Link href="/help/">Help</Link> · <Link href="/support/">Support</Link> · 
          <Link href="/conduct/">Code of Conduct</Link> · <Link href="/">Flux home</Link>
        </p>
      </div>
    </main>
  );
}
