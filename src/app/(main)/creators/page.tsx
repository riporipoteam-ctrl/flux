import Link from "next/link";
import type { CSSProperties } from "react";

export const metadata = {
  title: "Creators in Flux Rec — Flux",
  description:
    "Who content creators are in Flux Rec, how supporting a creator works, and what the support share means. No sign-in needed.",
};

const wrap: CSSProperties = {
  maxWidth: 760,
  margin: "0 auto",
  padding: "32px 24px 64px",
  lineHeight: 1.7,
};

export default function CreatorsPage() {
  return (
    <main style={wrap}>
      <h1>Content creators in Flux Rec</h1>
      <p>
        Flux Rec is built by its players. Content creators are the players who
        make the rooms, games, events, outfits and experiences everyone else
        plays — building with the Maker Pen, publishing rooms for the whole
        community, and running events that keep Flux Rec alive.
      </p>
      <p>
        If you arrived here from the <strong>More Info</strong> button on the
        in-game Support screen, this page explains what supporting a creator
        means and where the support share goes. No sign-in is needed to read
        it.
      </p>

      <h2>What does &ldquo;supporting a creator&rdquo; mean?</h2>
      <p>
        In game you can choose a creator to support — for example the builder
        of a room you love. While that creator is your supported creator, a
        share of your eligible purchases in Flux Rec is credited to them as a
        thank-you for what they make.
      </p>

      <h2>The support share, explained</h2>
      <ul>
        <li>
          <strong>It costs you nothing extra.</strong> The price you pay does
          not change. The support share comes out of the purchase itself — a
          portion goes to your chosen creator instead of all of it going to
          Flux Rec.
        </li>
        <li>
          <strong>It rewards the people who build.</strong> Creators earn from
          the share when their supporters buy eligible items, which helps them
          keep making rooms, games and events for everyone.
        </li>
        <li>
          <strong>You stay in control.</strong> You can change who you support
          or stop supporting at any time in game. Only one creator receives
          your support share at a time, and changing it applies from then on —
          past purchases are not moved.
        </li>
        <li>
          <strong>It is not a subscription.</strong> Supporting a creator does
          not charge you on a schedule and does not take tokens from your
          balance by itself. The share only applies when you make an eligible
          purchase.
        </li>
      </ul>

      <h2>How to support a creator</h2>
      <ol>
        <li>Open the creator&rsquo;s profile or one of their rooms in game.</li>
        <li>Tap <strong>Support</strong> and confirm that creator.</li>
        <li>
          That&rsquo;s it — your eligible purchases now send them a support
          share automatically.
        </li>
      </ol>

      <h2>Becoming a creator</h2>
      <p>
        Anyone can create in Flux Rec. Build a room, publish it for other
        players, and share it on Flux so people can find it. Creators are
        expected to follow the same rules as everyone else — original work,
        no stolen rooms passed off as your own, and nothing that breaks the{" "}
        <Link href="/conduct">Code of Conduct</Link>. Creators who break the
        rules can lose support eligibility as well as face normal enforcement.
      </p>

      <h2>Questions</h2>
      <p>
        <strong>Does the creator see what I bought?</strong> No. Creators see
        that they earned support, not your private purchase history.
      </p>
      <p>
        <strong>What if a creator I support breaks the rules?</strong> Report
        them like any other player — see{" "}
        <Link href="/reporting">how reporting works</Link> — and switch your
        support to someone else whenever you like.
      </p>
      <p>
        Still stuck? Visit <Link href="/support">Flux Support</Link> or read
        the <Link href="/help">Help page</Link>. You can read all of these
        without signing in.
      </p>
    </main>
  );
}
