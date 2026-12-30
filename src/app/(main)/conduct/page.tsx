import Link from "next/link";
export default function ConductPage() {
  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: 32 }}>
      <h1>Flux Rec Code of Conduct</h1>
      <p>Flux Rec is for everyone. Play fair, be kind, and keep it fun.</p>
      <h2>Not allowed</h2>
      <ul>
        <li>Harassment, hate speech, discrimination, or bullying</li>
        <li>Sexual content involving minors — zero tolerance, permanent ban</li>
        <li>Cheating, exploiting, or crashing rooms on purpose</li>
        <li>Scamming players out of tokens, items, or accounts</li>
        <li>Impersonating staff or other players</li>
        <li>Sharing personal information about other players</li>
      </ul>
      <h2>Enforcement</h2>
      <p>
        Breaking these rules can lead to warnings, voice bans, timed bans, or a
        permanent ban depending on severity. Ban screens show the reason,
        duration, and an appeal code.
      </p>
      <p>
        Think a ban was a mistake? <Link href="/appeal">Appeal it here</Link>. Seen
        someone break these rules? <Link href="/reporting">How reporting works</Link>.
        Need help with something else? <Link href="/support">Contact support</Link>.
      </p>
    </main>
  );
}
