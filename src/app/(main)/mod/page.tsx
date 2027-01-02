"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listModReports, modMe, proposeBan } from "@/services/fluxrec-admin";

/** Volunteer moderator menu: reports + ban proposals only. No admin access;
 *  bans apply only after the owner confirms them in the admin panel. */
export default function ModPage() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [reports, setReports] = useState<Record<string, unknown>[]>([]);
  const [username, setUsername] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    modMe()
      .then(() => {
        setAllowed(true);
        return listModReports();
      })
      .then((d) => setReports(d.reports))
      .catch(() => setAllowed(false));
  }, []);

  if (allowed === null) return <section className="rn-page"><div className="rn-empty"><h3>Checking moderator access…</h3></div></section>;
  if (!allowed) return <section className="rn-page"><div className="rn-empty"><h3>Volunteer moderators only</h3><p>Sign in with your Flux Rec account.</p></div></section>;

  return (
    <section className="rn-page rn-info-page" style={{ display: "grid", gap: 16 }}>
      <h1>Moderator menu</h1>
      <p>View reports and propose bans. The owner reviews every proposal — nobody is banned until they confirm.</p>
      <article className="x-card">
        <h2>Propose a ban</h2>
        <div style={{ display: "grid", gap: 8, maxWidth: 480 }}>
          <Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Player username" />
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" />
          <Button
            disabled={!username.trim() || !reason.trim()}
            onClick={() =>
              void proposeBan(username.trim(), reason.trim(), 0)
                .then(() => setMsg("Proposal sent for owner review."))
                .catch((e) => setMsg(String(e)))
            }
          >
            Send proposal
          </Button>
          {msg ? <p>{msg}</p> : null}
        </div>
      </article>
      <article className="x-card">
        <h2>Reports ({reports.length})</h2>
        {reports.map((r, i) => (
          <p key={i}>
            #{String(r.id)} · {String(r.report_kind ?? "player")} · reporter {String(r.reporter_player_id)} → reported{" "}
            {String(r.reported_player_id)} · {String(r.details ?? "")}
          </p>
        ))}
      </article>
    </section>
  );
}
