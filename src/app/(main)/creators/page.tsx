import Link from "next/link";
import {
  APPLY_CSS,
  ApplyHero,
  ApplyCta,
  OtherApplyCard,
  CREATOR_FORM_URL,
} from "@/components/landing/apply-info";

export const metadata = {
  title: "Content Creator Program — Flux Rec",
  description:
    "Apply to become an official Flux Rec Content Creator: verified badge in game, Support button for your fans, and half of the tokens from your fans' store purchases while support is active. 200-500 followers can qualify, 1,000+ can qualify directly. No sign-in needed.",
};

export default function CreatorsPage() {
  return (
    <main className="flux-apply rn-page rn-shop-layout">
      <style>{APPLY_CSS}</style>
      <aside className="rn-side-nav" aria-label="Creator Hub">
        <Link href="/creators" className="is-active">Creator Hub</Link>
        <Link href="/moderators">Moderators</Link>
        <Link href="/news">News</Link>
        <Link href="/rooms">Rooms</Link>
        <Link href="/events">Events</Link>
        <Link href="/support">Support</Link>
      </aside>
      <div className="flux-apply-wrap rn-shop-main">
        <h1 className="rn-page-title" style={{ fontSize: 32, lineHeight: "36px", margin: "0 0 24px" }}>
          Creator Hub
        </h1>
        <ApplyHero
          kicker="Flux Rec · Content Creator Program"
          titleA="Create. Get verified."
          titleB="Get supported."
          body="Make Flux Rec videos, streams and shorts on YouTube, TikTok, Twitch or anywhere your fans are. Approved creators get the verified badge in game and the Support button on their profile, so fans can support you directly."
          formUrl={CREATOR_FORM_URL}
          buttonLabel="Apply to become a Creator"
          buttonSmall="Application form · 200–500 can qualify · 1,000+ direct"
        />

        <div className="flux-apply-grid">
          <section className="flux-apply-card">
            <h2>✓ Verified badge</h2>
            <p>
              The verified badge shows on your Flux Rec profile in game, so
              players know it is really you and not an impersonator.
            </p>
          </section>
          <section className="flux-apply-card">
            <h2>♥ Support button</h2>
            <p>
              Fans tap <strong>Support</strong> on your profile. While you are
              their supported creator, you receive{" "}
              <strong>half of the tokens</strong> from their store purchases.
            </p>
          </section>
          <section className="flux-apply-card">
            <h2>★ Made for creators</h2>
            <p>
              YouTubers, TikTokers, streamers and short-form creators of every
              size — if you make Flux Rec content, this program is for you.
            </p>
          </section>
        </div>

        <section className="flux-apply-section">
          <h2>Who can apply?</h2>
          <div className="flux-apply-grid">
            <section className="flux-apply-card">
              <h3>You need</h3>
              <ul>
                <li>A Flux Rec account (your exact in-game username)</li>
                <li>A Discord account <em>or</em> a Flux social account</li>
                <li>
                  A public YouTube, TikTok, Twitch, Instagram, X or other
                  platform channel — you will paste the channel link in the
                  form
                </li>
              </ul>
            </section>
            <section className="flux-apply-card">
              <h3>Follower requirements</h3>
              <ul>
                <li>
                  <strong>200–500 followers/subscribers</strong> — you can
                  qualify after we review your channel and content
                </li>
                <li>
                  <strong>1,000+ followers/subscribers</strong> — you can
                  qualify directly once we check the channel is yours
                </li>
                <li>
                  Under 200? Keep growing and apply when you reach 200
                </li>
              </ul>
            </section>
            <section className="flux-apply-card">
              <h3>Prove it is your channel</h3>
              <p>
                Put your Flux Rec username in your channel About/bio or your
                latest video description, then paste that link in the form.
                That is how we know the channel belongs to you.
              </p>
            </section>
          </div>
        </section>

        <section className="flux-apply-section">
          <h2>How applying works</h2>
          <div className="flux-apply-grid">
            <section className="flux-apply-card">
              <h3>1. Fill in the form</h3>
              <p>
                Your Flux Rec username, Discord or Flux social, channel link,
                follower count, and what Flux Rec content you will film.
              </p>
            </section>
            <section className="flux-apply-card">
              <h3>2. We review your channel</h3>
              <p>
                We check your followers, your content and that the channel is
                really yours. Fake or bought followers do not count.
              </p>
            </section>
            <section className="flux-apply-card">
              <h3>3. Badge + Support go live</h3>
              <p>
                If approved, your verified badge and Support button are
                enabled on your in-game profile and fans can start supporting
                you.
              </p>
            </section>
          </div>
        </section>

        <section className="flux-apply-section">
          <h2>What will you film?</h2>
          <p>
            The form asks if you will film Flux Rec videos and what you plan
            to make — gameplay, room tours, tutorials, events, funny moments,
            livestreams, shorts/TikToks, reviews and news. Regular Flux Rec
            content is what keeps your badge and Support button active, so
            tell us your posting plan honestly.
          </p>
        </section>

        <section className="flux-apply-section">
          <h2>What does supporting a creator mean?</h2>
          <p>
            If you arrived here from the <strong>More Info</strong> button on
            the in-game Support screen: in game you can choose a creator to
            support — for example the builder of a room you love, or the
            creator whose videos you watch. While that creator is your
            supported creator, half of the tokens from your store purchases
            go to them as a thank-you for what they make.
          </p>
          <div className="flux-apply-grid">
            <section className="flux-apply-card">
              <h3>It costs you nothing extra</h3>
              <p>
                The price you pay does not change. The support share comes out
                of the purchase itself — a portion goes to your chosen
                creator instead of all of it going to Flux Rec.
              </p>
            </section>
            <section className="flux-apply-card">
              <h3>You stay in control</h3>
              <p>
                Change who you support or stop supporting at any time in game.
                Only one creator receives your support share at a time, and
                changing it applies from then on.
              </p>
            </section>
            <section className="flux-apply-card">
              <h3>It is not a subscription</h3>
              <p>
                Supporting a creator does not charge you on a schedule and
                does not take tokens from your balance by itself. The share
                only applies when you make a store purchase.
              </p>
            </section>
          </div>
          <p>
            To support a creator: open their profile or one of their rooms in
            game, tap <strong>Support</strong> and confirm. Creators see that
            they earned support, not your private purchase history.
          </p>
        </section>

        <section className="flux-apply-section">
          <h2>Creator rules</h2>
          <p>
            Creators follow the same rules as everyone else — original work,
            no stolen rooms or videos passed off as your own, no fake
            giveaways, no impersonating Ripo Team, and nothing that breaks
            the <Link href="/conduct">Code of Conduct</Link>. Disclose that
            you are in the Creator Program when required. The badge and
            Support button can be removed for inactivity, fake followers,
            rule breaks or misleading fans. Submitting an application does
            not guarantee approval.
          </p>
          <p>
            Questions? Visit <Link href="/support">Flux Support</Link>, read{" "}
            <Link href="/reporting">how reporting works</Link> or the{" "}
            <Link href="/help">Help page</Link> — all readable without
            signing in.
          </p>
        </section>

        <ApplyCta
          title="Ready to become a Flux Rec Creator?"
          body="You need a Flux Rec account, Discord or Flux social, and your channel link. 200–500 followers can qualify after review, 1,000+ can qualify directly."
          formUrl={CREATOR_FORM_URL}
          buttonLabel="Apply now"
        />
        <OtherApplyCard current="creators" />
      </div>
    </main>
  );
}
