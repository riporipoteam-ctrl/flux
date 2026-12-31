import Link from "next/link";
import { FLUXREC_MARK_DATA_URL } from "@/components/shared/fluxrec-mark";

export const CREATOR_FORM_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLSdF_XUgWTnhNrEhY4PxOr6E60PBjkvtgy-E2NZXzweb6u3qKA/viewform";
export const MODERATOR_FORM_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLSeKBJFKwwgEqlBhNT-BAvqRj7I1UseH5lBpo2B3gFXkngT25A/viewform";

/* Shared look for the public Creator / Moderator info pages.
   Dark Flux blue, big real Flux Rec mark on a white tile so the blue
   logo is clearly visible at every size. No sign-in needed. */
export const APPLY_CSS = `
.flux-apply{min-height:100dvh;width:100%;max-width:100vw;overflow-x:hidden;box-sizing:border-box;background:radial-gradient(1100px 620px at 85% -10%,rgba(29,155,240,.34),transparent 60%),radial-gradient(900px 520px at -10% 105%,rgba(29,155,240,.18),transparent 60%),#050b14;color:#e7f3fe}
.flux-apply-wrap{width:100%;max-width:1080px;margin:0 auto;padding:28px clamp(16px,4vw,40px) 72px;box-sizing:border-box}
.flux-apply-hero{display:grid;min-width:0;overflow:hidden;grid-template-columns:auto 1fr;gap:clamp(18px,4vw,40px);align-items:center;padding:clamp(22px,4vw,44px);border-radius:28px;border:1px solid rgba(125,190,245,.35);background:linear-gradient(150deg,rgba(16,48,86,.92),rgba(6,18,34,.94));box-shadow:0 30px 70px rgba(0,0,0,.5)}
@media(max-width:720px){.flux-apply-hero{grid-template-columns:minmax(0,1fr);text-align:center;justify-items:center}.flux-apply-hero>*{min-width:0;max-width:100%}.flux-apply-kicker{letter-spacing:.08em;overflow-wrap:break-word}.flux-apply-btn{width:100%;padding:15px 16px}}
.flux-apply-logo{width:clamp(150px,24vw,230px);height:clamp(150px,24vw,230px);border-radius:30px;background:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 18px 44px rgba(29,155,240,.45);flex:0 0 auto}
.flux-apply-logo img{width:84%;height:84%;object-fit:contain;display:block}
.flux-apply-kicker{color:#5db9f5;font-weight:800;letter-spacing:.16em;text-transform:uppercase;font-size:13px;margin:0 0 8px}
.flux-apply-hero h1{font-size:clamp(34px,5.6vw,58px);line-height:1.03;margin:0 0 12px;font-weight:900}
.flux-apply-hero h1 span{color:#1d9bf0}
.flux-apply-hero p{font-size:clamp(16px,2vw,19px);line-height:1.55;color:#b9d6ee;margin:0 0 22px;max-width:38em}
@media(max-width:720px){.flux-apply-hero p{margin-inline:auto}}
.flux-apply-btn{max-width:100%;box-sizing:border-box;text-align:center;display:inline-flex;flex-direction:column;align-items:center;gap:1px;background:linear-gradient(180deg,#2ea9f7,#1283d6);color:#fff!important;text-decoration:none;font-weight:900;font-size:19px;padding:15px 34px;border-radius:16px;box-shadow:0 12px 34px rgba(29,155,240,.45);transition:transform .15s ease,box-shadow .15s ease}
.flux-apply-btn:hover{transform:translateY(-2px);box-shadow:0 16px 42px rgba(29,155,240,.6)}
.flux-apply-btn small{font-weight:600;font-size:12.5px;opacity:.92}
.flux-apply-btn:focus-visible,.flux-apply-card a:focus-visible{outline:3px solid #7dd3fc;outline-offset:3px}
.flux-apply-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px;margin:22px 0}
.flux-apply-card{padding:20px;border-radius:20px;border:1px solid rgba(125,190,245,.3);background:rgba(10,24,42,.72)}
.flux-apply-card h2,.flux-apply-card h3{margin:0 0 8px;font-size:19px}
.flux-apply-card p,.flux-apply-card li{color:#b9d6ee;line-height:1.6;font-size:15.5px}
.flux-apply-card p{margin:0}
.flux-apply-card ul,.flux-apply-card ol{margin:0;padding-left:20px;display:grid;gap:6px}
.flux-apply-section{margin:34px 0 0}
.flux-apply-section>h2{font-size:clamp(24px,3.4vw,34px);margin:0 0 12px;font-weight:900}
.flux-apply-section>p{color:#b9d6ee;line-height:1.65;font-size:16.5px;max-width:52em}
.flux-apply-section a{color:#5db9f5}
.flux-apply-cta{margin-top:38px;text-align:center;padding:clamp(24px,4vw,40px);border-radius:28px;border:1px solid rgba(125,190,245,.35);background:linear-gradient(150deg,rgba(16,48,86,.92),rgba(6,18,34,.94))}
.flux-apply-cta h2{margin:0 0 10px;font-size:clamp(26px,4vw,38px);font-weight:900}
.flux-apply-cta p{color:#b9d6ee;line-height:1.6;margin:0 auto 22px;max-width:40em}
.flux-apply-other{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px;margin-top:22px}
.flux-apply-other a{display:block;padding:20px;border-radius:20px;border:1px solid rgba(125,190,245,.3);background:rgba(10,24,42,.72);color:#e7f3fe;text-decoration:none;transition:border-color .15s ease,transform .15s ease}
.flux-apply-other a:hover{border-color:#1d9bf0;transform:translateY(-2px)}
.flux-apply-other strong{display:block;font-size:18px;margin-bottom:6px}
.flux-apply-other span{color:#93b9d8;font-size:14.5px;line-height:1.5}
`;

export function ApplyHero({
  kicker,
  titleA,
  titleB,
  body,
  formUrl,
  buttonLabel,
  buttonSmall,
}: {
  kicker: string;
  titleA: string;
  titleB: string;
  body: string;
  formUrl: string;
  buttonLabel: string;
  buttonSmall: string;
}) {
  return (
    <section className="flux-apply-hero">
      <div className="flux-apply-logo">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={FLUXREC_MARK_DATA_URL} alt="Flux Rec logo" />
      </div>
      <div>
        <p className="flux-apply-kicker">{kicker}</p>
        <h1>
          {titleA} <span>{titleB}</span>
        </h1>
        <p>{body}</p>
        <a
          className="flux-apply-btn"
          href={formUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {buttonLabel}
          <small>{buttonSmall}</small>
        </a>
      </div>
    </section>
  );
}

export function ApplyCta({
  title,
  body,
  formUrl,
  buttonLabel,
}: {
  title: string;
  body: string;
  formUrl: string;
  buttonLabel: string;
}) {
  return (
    <section className="flux-apply-cta">
      <h2>{title}</h2>
      <p>{body}</p>
      <a
        className="flux-apply-btn"
        href={formUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        {buttonLabel}
        <small>Opens the application form · No Flux sign-in needed to apply</small>
      </a>
    </section>
  );
}

export function OtherApplyCard({ current }: { current: "creators" | "moderators" }) {
  return (
    <div className="flux-apply-other">
      {current !== "creators" && (
        <Link href="/creators">
          <strong>Content Creator Program →</strong>
          <span>
            Verified badge in game and the Support button for your fans.
            200–500 followers can qualify, 1,000+ can qualify directly.
          </span>
        </Link>
      )}
      {current !== "moderators" && (
        <Link href="/moderators">
          <strong>Volunteer Moderators →</strong>
          <span>
            Help keep Flux Rec safe and friendly. See what moderators do and
            apply to join the team.
          </span>
        </Link>
      )}
      <Link href="/download/">
        <strong>Download Flux Rec →</strong>
        <span>OUT NOW and free. Windows launcher, auto-updates included.</span>
      </Link>
    </div>
  );
}
