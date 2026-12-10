"use client";

import { Gamepad2 } from "lucide-react";
import { clearSession } from "@/services/fluxrec-account";
import { GameLinkForm, useLinkedGame } from "@/components/fluxrec/game-link";
import { XSectionTitle } from "@/components/x/x-ui";

export function GameAccountSettings() {
  const { linked, session, gameUsername } = useLinkedGame();
  return (
    <section>
      <XSectionTitle>Flux Rec account</XSectionTitle>
      <div className="fluxrec-card mx-4 mb-2">
        <p className="flex items-center gap-2 font-bold"><Gamepad2 className="h-5 w-5 text-[var(--fluxrec-blue)]" />
          {linked ? `Linked to @${session?.account.username}` : gameUsername ? `Linked to @${gameUsername} — log in again to use tokens` : "Link your game account"}
        </p>
        <p className="fluxrec-muted">Use your Flux Tokens, daily challenges and Flux Rec photos on Flux.</p>
        {linked ? (
          <button type="button" className="fluxrec-btn is-ghost" onClick={() => clearSession()}>Log out of Flux Rec on this device</button>
        ) : (
          <GameLinkForm />
        )}
      </div>
    </section>
  );
}
