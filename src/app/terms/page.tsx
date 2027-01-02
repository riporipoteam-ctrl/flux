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
        <h1>Terms of Service</h1>
        <p className="rn-info-sub">Flux / Flux Rec terms — no sign-in needed.</p>
        <p>By using Flux and Flux Rec you agree to play fair, respect other players, and follow the Code of Conduct. Accounts, tokens, Plus and room boosts are virtual items with no cash value. We may suspend accounts that cheat, harass, or abuse the service. The service is provided as-is; features may change.</p>
        <p className="rn-info-foot">
          <Link href="/help/">Help</Link> · <Link href="/support/">Support</Link> · 
          <Link href="/conduct/">Code of Conduct</Link> · <Link href="/">Flux home</Link>
        </p>
      </div>
    </main>
  );
}
