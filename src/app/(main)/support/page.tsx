import Link from "next/link";
export default function SupportPage() {
  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: 32 }}>
      <h1>Flux Support</h1>
      <p>Need help with Flux Rec or your Flux account?</p>
      <ul>
        <li>Banned and want to appeal? <Link href="/appeal">Submit a ban appeal</Link> with the appeal code from your ban screen.</li>
        <li>Rules question? Read the <Link href="/conduct">Code of Conduct</Link>.</li>
        <li>Reporting a player or room? See <Link href="/reporting">how reporting works</Link>.</li>
        <li>Supporting a creator in game? See <Link href="/creators">creators and the support share</Link>.</li>
        <li>Account, tokens, Plus, or shop issue? Message the owner in game (@Ripo6000) or post on Flux and tag the team.</li>
      </ul>
      <p>Include your Flux Rec username in every message so we can find your account fast.</p>
    </main>
  );
}
