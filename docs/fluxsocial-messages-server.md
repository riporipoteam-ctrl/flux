# Messages sync (website ↔ game) — audit, backend gap, deploy route

Ordered 2027-01-02: website Messages = the same inbox as in-game, both
directions, read/unread consistent.

## Audit findings

**Game messaging (rrflux `server/apps/chat`)** — complete and live:
`GET /thread` (list, `latestMessage`, per-member `lastReadMessageId`),
`POST /thread/withmembers` (fetch-or-create exact member set),
`GET /thread/:id` + `GET /thread/:id/message` (history, newest first),
`POST /thread/:id` (send), `POST /thread` (create + first message),
`PUT|POST /thread/:id/read` + `/message/:messageId/read`, rename/leave/
snooze/favorite/member-add, party threads. Storage: shared D1 tables
`message_thread` / `thread_member` / `message`; message envelope
`{"Type":0,"Version":1,"Data":"…"}` (v2 prefixes Data with `<=>`), system
sender `-5` for started/joined/left notices, profanity mask on Data, and a
`ChatMessageReceived` push through the notify hub to every member on send.
Player ids are numeric game account ids.

**The gap:** the chat worker only accepts the game client's JWT
(`validateAndGetAccountId`) and serves **no CORS**. The website holds the
opaque Flux Social session token instead, so it cannot call chat directly.
There is no existing website-token route to threads/messages, and no
endpoint that mints a game JWT for a website session.

**Old website messages** were a separate Firestore inbox
(`conversations`/`messages`, mutual-follow gate) — not the game inbox at
all. That is what this lane replaces on `/messages`. The Firestore service
(`src/services/chats.ts`) stays for calls/share surfaces that still use it;
it is no longer the Messages inbox.

**Already reusable, no change needed:** accounts worker CORS (`*`, bearer
auth), `/account/search?name=` (username prefix over ALL game accounts,
game-only included), `/account/bulk?id=` (names/avatars by id),
`fluxsocial` session resolver, `gameAvatarUrl()` on the site.

## Server change (minimal, ready to apply)

`docs/server/fluxsocial-messages.ts.txt` is a drop-in module for rrflux
`server/apps/accounts/src/fluxsocial-messages.ts`. It registers, behind the
website session (or game JWT):

- `GET /fluxsocial/messages/threads?limit=` → `{ me, threads[] }` with
  `unreadCount` + `otherReadMessageId` enriched
- `GET /fluxsocial/messages/threads/:id?limit=&before=` → `{ thread, messages[] }`
- `POST /fluxsocial/messages/threads` `{ playerIds, text?, name? }`
  (fetch-or-create exact member set; targets must be real game accounts;
  new thread announces itself in-game like `/thread/withmembers`)
- `POST /fluxsocial/messages/threads/:id` `{ text }` (same envelope, same
  censor, same ChatMessageReceived push, sender read-pointer advanced)
- `POST /fluxsocial/messages/threads/:id/read` `{ messageId? }`

Wire-up in `accounts.app.ts`: import + `registerFluxSocialMessages(app)`.
No schema change, no migration — accounts already binds the shared D1 and
the notifications hub. It was **not** applied inside the rrflux checkout
from this lane (that tree is on another branch with unrelated work, and a
security check flagged executing/building inside it); apply + test it in
rrflux with the accounts integration tests (`fluxsocial.test.ts` harness:
seed a session + thread, assert list/send/read + push payload).

## Friends-only (2027-01-02)

Messaging is friends-only, enforced server-side in the accounts module:
actual game friends only (`relationship_type = Friend`). Creating a
DM/group with a non-friend returns 403, sending in an existing
non-friend DM returns 403, and threads carry `canMessage` so the
website renders non-friend DMs read-only (history visible, like the
game inbox — not hidden). Group/club/party threads stay writable.
`GET /fluxsocial/messages/friends` lists the caller's game friends for
compose/search/profile gating. Deploy accounts before (or with) the
website build that gates on it; on an older backend the website hides
Message actions it cannot verify as friends.

## Deploy order (important)

1. Apply the module in rrflux, run accounts tests, deploy **accounts only**
   (`just deploy -F accounts` per `server/DEPLOYING.md`).
2. Verify signed-in: `GET https://accounts.ripo-ripoteam.workers.dev/fluxsocial/messages/threads`
   with a website session returns the in-game thread list.
3. Then publish the website batch. If the site ships first, `/messages`
   shows an honest "backend update still rolling out" error with retry —
   it never fakes a separate inbox.

Note: the local rrflux checkout also lacks `/fluxsocial/session-from-signin`
which the live site already calls, so that checkout lags production —
reconcile before deploying accounts so nothing live is regressed.

## Website wiring (this branch)

- `src/services/game-messages.ts` — typed client for the routes above +
  `/account/search` + `/account/bulk`; envelope parsing (`<=>`, mentions,
  system notices), unread/merge helpers (unit-tested).
- `/messages` — rec.net sidebar layout, Flux blue accent
  (`src/styles/flux-messages.css`, page-scoped): thread list
  (avatar/name/last message/time/unread badge/Party-Club chips), history
  with day dividers + load-older, optimistic send, compose with game-player
  search (DM or group), poll 3s open thread / 5s list (hidden-tab paused),
  opening a thread moves the shared read pointer, "Read" receipt from
  other members' pointers, empty/error/signed-out states.
- Deep links: `/messages?thread=<id>`, `?player=<accountId>`,
  `?to=<username>`; share-post prefill kept.
- Message buttons: profile (`[username]/page-client`), search people rows
  (`explore`), room creator (`room`) → game-inbox deep links.
- Removed from the inbox UI (game envelope has no website equivalent):
  file/GIF attach and call buttons. Calls still exist at `/messages/call`
  on the old Firestore service but have no entry point from the game inbox.

## Known limits

- DM privacy follows the game: `checkCanSendDirectMessageWithPrivacySetting`
  always allows today, so website DMs are not mutual-follow gated anymore.
  Enforce privacy in chat + here together if that changes.
- Player search is username-prefix (the existing endpoint), not substring.
- Non-text game payloads (invites/images, Type ≠ 0) render their Data text
  or "Sent something in-game" — no fake rendering.
- Polling, not a socket: the notify hub is a game-client SignalR channel;
  3s/5s polling is the instant-feeling website equivalent.

## Ripoyt tap-test (signed-in proof, both directions)

1. Website → game: open flux.sitey.my/messages, send a message to a player,
   open Flux Rec — the same thread shows it (live if already in the chat).
2. Game → website: reply in-game — it appears on the website within ~3s
   with the thread on top; unread badge shows if you're on another thread.
3. Read sync: read it in-game → website badge clears within ~5s; open it
   on the website → in-game shows it read.
4. New player: search a game-only username on the website, message them —
   thread appears in their game inbox; profile/search/room "Message"
   buttons land in the same thread.
