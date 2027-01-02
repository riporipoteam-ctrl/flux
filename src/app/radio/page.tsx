import Link from "next/link";
import { FluxRecLogo } from "@/components/recnet/flux-rec-logo";

// Flux Rec radio: the 9 in-game stations (tracks 42-50), streamed from the
// GitHub prerelease `radio-update50` (Range-capable, zero Workers quota).
// preload="none" is load-bearing: each mix is ~20-32 MB, so the page must
// not pull any audio until a player presses play.
const RELEASE =
  "https://github.com/riporipoteam-ctrl/rrflux/releases/download/radio-update50";

const STATIONS = [
  { track: 42, name: "FLUX FM", file: "42-flux-fm.mp3", minutes: 33, favourite: true, note: "Home of “Meet Me in Flux Rec”" },
  { track: 45, name: "LOBBY CLASSICS", file: "45-lobby-classics.mp3", minutes: 33, favourite: true, note: "The dorm-room staple" },
  { track: 43, name: "NEON FM", file: "43-neon-fm.mp3", minutes: 33, favourite: false, note: "" },
  { track: 44, name: "F-ROCK", file: "44-f-rock.mp3", minutes: 33, favourite: false, note: "" },
  { track: 46, name: "VELVET FM", file: "46-velvet-fm.mp3", minutes: 30, favourite: false, note: "" },
  { track: 47, name: "STROBE FM", file: "47-strobe-fm.mp3", minutes: 27, favourite: false, note: "" },
  { track: 48, name: "PERREO FM", file: "48-perreo-fm.mp3", minutes: 30, favourite: false, note: "" },
  { track: 49, name: "RIMO CTRL FM", file: "49-rimo-ctrl-fm.mp3", minutes: 30, favourite: false, note: "" },
  { track: 50, name: "THE NORTH POLE FM", file: "50-north-pole-fm.mp3", minutes: 44, favourite: false, note: "Winter special" },
] as const;

export const metadata = {
  title: "Flux Rec Radio",
  description:
    "Listen to all 9 Flux Rec radio stations — FLUX FM, LOBBY CLASSICS and more.",
};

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
      <div className="rn-info-main" style={{ maxWidth: 1582 }}>
        <p className="rn-radio-kicker">Flux Rec</p>
        <h1>Flux Rec Radio</h1>
        <p className="rn-info-sub">
          All 9 stations from in-game, right here. Press play — nothing
          downloads until you do. No sign-in needed to listen.
        </p>
        <div className="rn-radio-grid">
          {STATIONS.map((s) => (
            <section
              key={s.track}
              aria-label={`Listen to ${s.name}`}
              className={`rn-radio-card${s.favourite ? " is-favourite" : ""}`}
            >
              <p className="rn-radio-kicker">
                {s.favourite ? "★ FAVOURITE · " : ""}STATION {s.track} · {s.minutes} MIN MIX
              </p>
              <h2>{s.name}</h2>
              <p>{s.note || "\u00a0"}</p>
              <audio controls preload="none" src={`${RELEASE}/${s.file}`}>
                Your browser does not support audio playback.
              </audio>
            </section>
          ))}
        </div>
        <p className="rn-info-foot">
          Same stations play on the Radio prop in-game.{" "}
          <Link href="/download">Download Flux Rec</Link>
        </p>
      </div>
    </main>
  );
}
