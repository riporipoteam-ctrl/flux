import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync("src/services/game-messages.ts", "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});

function load() {
  const exports = {};
  runInNewContext(outputText, {
    exports,
    console,
    require: (name) => {
      if (name.includes("fluxrec-pairing")) {
        return {
          ensureFluxConnection: async () => null,
          gameAvatarUrl: (v) => (v ? `https://img.example/${v}` : null),
          getFluxRecApiBase: () => "https://accounts.example",
          readStoredFluxAccount: () => ({ accountId: 7 }),
          readStoredFluxToken: () => "token",
        };
      }
      throw new Error(`unexpected require ${name}`);
    },
  });
  return exports;
}

test("envelope parsing: v1, v2 <=>, plain text, non-text", () => {
  const api = load();
  assert.deepEqual(
    { ...api.parseMessageText('{"Type":0,"Version":1,"Data":"hi"}') },
    { text: "hi", type: 0 }
  );
  assert.equal(api.parseMessageText('{"Type":0,"Version":2,"Data":"<=>yo"}').text, "yo");
  assert.deepEqual({ ...api.parseMessageText("plain row") }, { text: "plain row", type: null });
  assert.equal(api.parseMessageText('{"Type":3,"Version":1}').text, "");
  assert.equal(api.textEnvelope("hello"), '{"Type":0,"Version":1,"Data":"hello"}');
});

test("mentions render with known names, fall back safely", () => {
  const api = load();
  const names = new Map([[42, "Ripo6000"]]);
  assert.equal(api.renderMentions("Player <@U42> started a chat", names), "Player @Ripo6000 started a chat");
  assert.equal(api.renderMentions("Player <@U99> joined", names), "Player @player joined");
});

test("unread: server count, pointer fallback, own/system never unread", () => {
  const api = load();
  const base = { unreadCount: 0, lastReadMessageId: 10, latestMessage: null };
  assert.equal(api.isThreadUnread({ ...base, unreadCount: 2 }, 7), true);
  assert.equal(
    api.isThreadUnread({ ...base, latestMessage: { chatMessageId: 11, senderPlayerId: 9 } }, 7),
    true
  );
  assert.equal(
    api.isThreadUnread({ ...base, latestMessage: { chatMessageId: 11, senderPlayerId: 7 } }, 7),
    false
  );
  assert.equal(
    api.isThreadUnread({ ...base, latestMessage: { chatMessageId: 11, senderPlayerId: -5 } }, 7),
    false
  );
  assert.equal(
    api.isThreadUnread({ ...base, latestMessage: { chatMessageId: 10, senderPlayerId: 9 } }, 7),
    false
  );
});

test("merge dedupes polled pages and drops optimistic ids", () => {
  const api = load();
  const m = (id) => ({ chatMessageId: id });
  const merged = api.mergeMessages([m(1), m(2), m(-123)], [m(2), m(3)]);
  assert.deepEqual([...merged.map((x) => x.chatMessageId)], [1, 2, 3]);
});
