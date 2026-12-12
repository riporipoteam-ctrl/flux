"use client";

import { useState } from "react";

export default function AppealPage() {
  const [username, setUsername] = useState("");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  const submit = async () => {
    setState("sending");
    try {
      const res = await fetch("https://api.ripo-ripoteam.workers.dev/api/ban-appeals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, code, message }),
      });
      if (!res.ok) throw new Error("failed");
      setState("sent");
    } catch {
      setState("error");
    }
  };

  if (state === "sent") {
    return (
      <main style={{ maxWidth: 640, margin: "0 auto", padding: 32 }}>
        <h1>Appeal sent ✅</h1>
        <p>We got your appeal. If it is approved, your ban lifts immediately — no game restart needed.</p>
      </main>
    );
  }

  return (
    <main style={{ maxWidth: 640, margin: "0 auto", padding: 32 }}>
      <h1>Appeal your ban</h1>
      <p>Enter your Flux Rec username, the appeal code from your ban screen (looks like FLUX-123), and why the ban should be lifted.</p>
      <div style={{ display: "grid", gap: 12, marginTop: 20 }}>
        <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Flux Rec username" style={{ padding: 14, borderRadius: 14 }} />
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Appeal code (FLUX-…)" style={{ padding: 14, borderRadius: 14 }} />
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Why should this ban be lifted?" rows={6} style={{ padding: 14, borderRadius: 14 }} />
        <button
          onClick={() => void submit()}
          disabled={state === "sending" || !username.trim() || !message.trim()}
          style={{ padding: 14, borderRadius: 99, fontWeight: 900, background: "#1d9bf0", color: "#fff", border: 0 }}
        >
          {state === "sending" ? "Sending…" : "Send appeal"}
        </button>
        {state === "error" ? <p>Something went wrong — try again.</p> : null}
      </div>
    </main>
  );
}
