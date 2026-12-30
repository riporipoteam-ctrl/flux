import Link from "next/link";
import type { CSSProperties } from "react";

export const metadata = {
  title: "Reporting in Flux Rec — Flux",
  description:
    "How to report a player, room or message in Flux Rec and on Flux, what happens after you report, and how to appeal. No sign-in needed.",
};

const wrap: CSSProperties = {
  maxWidth: 760,
  margin: "0 auto",
  padding: "32px 24px 64px",
  lineHeight: 1.7,
};

export default function ReportingPage() {
  return (
    <main style={wrap}>
      <h1>Reporting in Flux Rec</h1>
      <p>
        If someone breaks the <Link href="/conduct">Code of Conduct</Link>,
        report them. Reports go to the Flux Rec admin team for review — you
        do not need to sign in to read how it works.
      </p>

      <h2>Report a player in game</h2>
      <ol>
        <li>Open the player&rsquo;s profile, or find them in the room&rsquo;s player list.</li>
        <li>Tap <strong>Report</strong>.</li>
        <li>Pick the reason that fits best — harassment, cheating, scamming, inappropriate content, or another rule break.</li>
        <li>Add a short description of what happened, then send.</li>
      </ol>
      <p>
        You can also report a room itself if the room or its content breaks
        the rules, using the report option in the room menu.
      </p>

      <h2>Report on Flux</h2>
      <p>
        On the Flux social site, use the report action on the specific post,
        profile, group or message. Only the item you report is sent for
        review — admins do not get blanket access to your private chats.
      </p>

      <h2>What happens after you report</h2>
      <ul>
        <li>Your report lands in the admin reports queue with the details you gave.</li>
        <li>An admin reviews it against the Code of Conduct before any action is taken.</li>
        <li>Action can range from a warning or voice ban to a timed or permanent ban, depending on severity.</li>
        <li>The player you reported is not told who reported them.</li>
      </ul>

      <h2>Protect yourself right away</h2>
      <p>
        Reporting and blocking are separate: block or mute the player so they
        cannot keep bothering you while the report is reviewed. Never share
        personal information with someone who is harassing you, and leave any
        room that feels unsafe.
      </p>

      <h2>Urgent safety issues</h2>
      <p>
        Anything involving the safety of a minor, threats of real-world harm,
        or sexual content involving minors is zero tolerance. Report it in
        game immediately and also contact <Link href="/support">Flux Support</Link>{" "}
        with the username involved so it can be dealt with first.
      </p>

      <h2>Fair reporting</h2>
      <p>
        Report what actually happened. Mass false reports, or reporting
        someone to get them banned for winning a game or disagreeing with
        you, is itself a rule break.
      </p>

      <h2>Think a ban was a mistake?</h2>
      <p>
        Ban screens show the reason, duration and an appeal code.{" "}
        <Link href="/appeal">Submit a ban appeal</Link> with that code — no
        sign-in needed. For anything else, see{" "}
        <Link href="/support">Flux Support</Link> or the{" "}
        <Link href="/help">Help page</Link>.
      </p>
    </main>
  );
}
