import Link from "next/link";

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
    <main
      style={{
        minHeight: "100dvh",
        background:
          "radial-gradient(1100px 600px at 80% -10%,rgba(29,155,240,.28),transparent 60%),radial-gradient(900px 500px at -10% 110%,rgba(29,155,240,.16),transparent 60%),#050b14",
        color: "#e7f3fe",
        fontFamily: "system-ui,sans-serif",
        padding: "56px 20px 72px",
        boxSizing: "border-box",
      }}
    >
      <div style={{ maxWidth: 980, margin: "0 auto" }}>
        <p
          style={{
            color: "#5db9f5",
            fontWeight: 800,
            letterSpacing: ".16em",
            textTransform: "uppercase",
            fontSize: 13,
            margin: "0 0 10px",
          }}
        >
          Flux Rec
        </p>
        <h1 style={{ fontSize: "clamp(36px,6vw,56px)", lineHeight: 1.05, margin: "0 0 14px", fontWeight: 900 }}>
          Flux Rec <span style={{ color: "#1d9bf0" }}>Radio</span>
        </h1>
        <p style={{ color: "#b9d6ee", fontSize: 18, lineHeight: 1.55, maxWidth: 640, margin: "0 0 36px" }}>
          All 9 stations from in-game, right here. Press play — nothing
          downloads until you do. No sign-in needed to listen.
        </p>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))",
            gap: 16,
          }}
        >
          {STATIONS.map((s) => (
            <section
              key={s.track}
              aria-label={`Listen to ${s.name}`}
              style={{
                background: "rgba(13,32,52,.72)",
                border: s.favourite
                  ? "1px solid rgba(29,155,240,.65)"
                  : "1px solid rgba(93,185,245,.22)",
                borderRadius: 18,
                padding: 20,
              }}
            >
              <p style={{ color: "#5db9f5", fontWeight: 800, fontSize: 12, letterSpacing: ".14em", margin: "0 0 6px" }}>
                {s.favourite ? "★ FAVOURITE · " : ""}STATION {s.track} · {s.minutes} MIN MIX
              </p>
              <h2 style={{ fontSize: 24, margin: "0 0 6px", fontWeight: 900 }}>{s.name}</h2>
              {s.note ? (
                <p style={{ color: "#b9d6ee", margin: "0 0 14px", lineHeight: 1.45 }}>{s.note}</p>
              ) : (
                <p style={{ margin: "0 0 14px" }}>&nbsp;</p>
              )}
              <audio controls preload="none" src={`${RELEASE}/${s.file}`} style={{ width: "100%" }}>
                Your browser does not support audio playback.
              </audio>
            </section>
          ))}
        </div>

        <p style={{ color: "#7fa8c9", marginTop: 36, lineHeight: 1.55 }}>
          Same stations play on the Radio prop in-game.{" "}
          <Link href="/download" style={{ color: "#5db9f5" }}>
            Download Flux Rec
          </Link>
        </p>
      </div>
    </main>
  );
}
