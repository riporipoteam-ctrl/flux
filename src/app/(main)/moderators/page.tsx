import Link from "next/link";
import {
  APPLY_CSS,
  ApplyHero,
  ApplyCta,
  OtherApplyCard,
  MODERATOR_FORM_URL,
} from "@/components/landing/apply-info";

export const metadata = {
  title: "Volunteer Moderators — Flux Rec",
  description:
    "Apply to become a volunteer moderator in Flux Rec. Help keep players safe, answer questions, watch rooms and handle reports fairly. You need a Flux Rec account and a Discord or Flux social account. No sign-in needed to read or apply.",
};

export default function ModeratorsPage() {
  return (
    <main className="flux-apply">
      <style>{APPLY_CSS}</style>
      <div className="flux-apply-wrap">
        <ApplyHero
          kicker="Flux Rec · Volunteer Moderators"
          titleA="Keep Flux Rec"
          titleB="safe & friendly."
          body="Volunteer moderators are trusted players who help the community every day — welcoming new players, answering questions, watching rooms, and handling reports fairly so everyone can just play."
          formUrl={MODERATOR_FORM_URL}
          buttonLabel="Apply to become a Moderator"
          buttonSmall="Application form · Volunteer role · No Flux sign-in needed"
        />

        <div className="flux-apply-grid">
          <section className="flux-apply-card">
            <h2>🛡 Keep players safe</h2>
            <p>
              Watch rooms and chat, step in when someone is being bullied or
              harassed, and escalate serious problems to Ripo Team.
            </p>
          </section>
          <section className="flux-apply-card">
            <h2>💬 Help the community</h2>
            <p>
              Answer questions, help new players find their feet, and keep
              Discord and Flux social friendly and on topic.
            </p>
          </section>
          <section className="flux-apply-card">
            <h2>⚖ Fair, always</h2>
            <p>
              Same rules for everyone — including friends. Moderators explain
              the rules calmly and never abuse their powers.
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
                <li>Time to actually moderate — tell us your real availability</li>
              </ul>
            </section>
            <section className="flux-apply-card">
              <h3>Your availability</h3>
              <p>
                The form asks how many hours a day you can moderate, which
                days, what times you are usually online, and whether you can
                help on weekends and during events. Honest answers beat big
                promises.
              </p>
            </section>
            <section className="flux-apply-card">
              <h3>Experience helps, not required</h3>
              <p>
                Moderated a Discord server, another game or a community
                before? Tell us where. No experience? Tell us how you would
                handle the situations in the form — judgement matters most.
              </p>
            </section>
          </div>
        </section>

        <section className="flux-apply-section">
          <h2>What moderators do</h2>
          <div className="flux-apply-grid">
            <section className="flux-apply-card">
              <h3>Day to day</h3>
              <ul>
                <li>Be present in rooms, Discord and Flux social</li>
                <li>Welcome new players and answer questions</li>
                <li>Watch for bullying, spam, cheating and unsafe content</li>
                <li>Handle reports and explain decisions politely</li>
              </ul>
            </section>
            <section className="flux-apply-card">
              <h3>How you will handle it</h3>
              <p>
                The form walks through real situations: a player bullying
                someone, a reported cheater you did not see, your own friend
                breaking a rule, spam everywhere, personal information being
                shared, and two players arguing. Answer step by step, the way
                you would really do it.
              </p>
            </section>
            <section className="flux-apply-card">
              <h3>Escalate, don’t argue</h3>
              <p>
                Serious problems go to Ripo Team. Moderators stay calm, keep
                reports and private player information private, and never
                share them outside the team.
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
                Your Flux Rec username, Discord or Flux social, availability,
                experience, languages, and the scenario questions.
              </p>
            </section>
            <section className="flux-apply-card">
              <h3>2. We review your application</h3>
              <p>
                We look at your account, your history in the community and
                how you answered. Submitting does not guarantee approval.
              </p>
            </section>
            <section className="flux-apply-card">
              <h3>3. Join the mod team</h3>
              <p>
                If approved, you get moderator tools and join the team
                channels so you can coordinate with other moderators.
              </p>
            </section>
          </div>
        </section>

        <section className="flux-apply-section">
          <h2>Moderator rules</h2>
          <p>
            This is a <strong>volunteer</strong> role, not a paid job.
            Moderators are fair to everyone including friends, never abuse
            their powers, keep reports and private information private, and
            follow the <Link href="/conduct">Code of Conduct</Link> like
            every player. Moderator status can be removed for inactivity,
            favouritism, leaking private information or breaking the rules.
          </p>
          <p>
            Not applying, but need help? See{" "}
            <Link href="/reporting">how reporting works</Link>, visit{" "}
            <Link href="/support">Flux Support</Link> or read the{" "}
            <Link href="/help">Help page</Link> — all readable without
            signing in.
          </p>
        </section>

        <ApplyCta
          title="Ready to help moderate Flux Rec?"
          body="You need a Flux Rec account and a Discord or Flux social account. Tell us your availability and how you would handle real situations."
          formUrl={MODERATOR_FORM_URL}
          buttonLabel="Apply now"
        />
        <OtherApplyCard current="moderators" />
      </div>
    </main>
  );
}
