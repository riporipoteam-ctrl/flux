import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync("src/services/flux-fallback.ts", "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});

function load() {
  const map = new Map();
  const localStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    key: (i) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
  };
  const exports = {};
  runInNewContext(outputText, {
    exports,
    console,
    Event: class { constructor(type) { this.type = type; } },
    process: { env: {} },
    window: { localStorage, dispatchEvent: () => true },
  });
  return { api: exports, map };
}

test("429/1027 quota and 5xx are unavailable; 4xx are real answers", () => {
  const { api } = load();
  assert.equal(api.isBackendUnavailableStatus(429), true);
  assert.equal(api.isBackendUnavailableStatus(500), true);
  assert.equal(api.isBackendUnavailableStatus(503), true);
  assert.equal(api.isBackendUnavailableStatus(401), false);
  assert.equal(api.isBackendUnavailableStatus(404), false);
  assert.equal(api.isBackendUnavailableStatus(200), false);
});

test("read cache serves stale data within max age, expires after", () => {
  const { api } = load();
  api.writeReadCache("rooms:hot", [{ roomId: 2, name: "RecCenter" }]);
  assert.deepEqual(
    JSON.parse(JSON.stringify(api.readReadCache("rooms:hot", 60_000))),
    [{ roomId: 2, name: "RecCenter" }]
  );
  assert.equal(api.readReadCache("rooms:hot", -1), null);
  assert.equal(api.readReadCache("missing", 60_000), null);
});

test("outbox dedupes by key (last write wins) and stores no token", () => {
  const { api, map } = load();
  api.enqueueOutbox({ key: "privacy", method: "POST", path: "/fluxsocial/privacy", body: { showRooms: false } });
  api.enqueueOutbox({ key: "privacy", method: "POST", path: "/fluxsocial/privacy", body: { showRooms: true } });
  api.enqueueOutbox({ key: "photo-visibility:9", method: "PATCH", path: "/fluxsocial/photos/9", body: { visibility: "public" } });
  const entries = api.readOutbox();
  assert.equal(entries.length, 2);
  assert.equal(entries.find((e) => e.key === "privacy").body.showRooms, true);
  assert.equal(JSON.stringify([...map.values()]).includes("Bearer"), false);
});

test("flush: 2xx applies, 429 keeps + stops, 4xx drops", async () => {
  const { api } = load();
  api.enqueueOutbox({ key: "a", method: "POST", path: "/a", body: {} });
  api.enqueueOutbox({ key: "b", method: "POST", path: "/b", body: {} });
  api.enqueueOutbox({ key: "c", method: "POST", path: "/c", body: {} });
  const statuses = { "/a": 200, "/b": 429, "/c": 200 };
  let sent = [];
  let result = await api.flushOutbox(async (e) => { sent.push(e.path); return statuses[e.path]; });
  assert.deepEqual(sent, ["/a", "/b"]); // stopped at quota, c not attempted
  assert.equal(result.applied, 1);
  assert.equal(result.remaining, 2);
  assert.equal(api.getDegradedState().degraded, true);

  result = await api.flushOutbox(async (e) => (e.path === "/b" ? 400 : 200));
  assert.equal(result.dropped, 1);
  assert.equal(result.applied, 1);
  assert.equal(result.remaining, 0);
  assert.equal(api.getDegradedState().degraded, false);
});

test("flush keeps everything when network throws", async () => {
  const { api } = load();
  api.enqueueOutbox({ key: "a", method: "POST", path: "/a", body: {} });
  const result = await api.flushOutbox(async () => { throw new Error("down"); });
  assert.equal(result.remaining, 1);
});

test("CMO gate: today's live health shape (no replication) must NOT serve", () => {
  const { api } = load();
  // Exact shape returned by https://vm-server-studio.azurewebsites.net/health
  // on 2026-12-23 (0 accounts, replication not verified).
  assert.equal(api.cmoMayServeReads({ ok: true, dbWritable: true, online: 0 }), false);
  assert.equal(api.cmoMayServeReads(null), false);
  assert.equal(api.cmoMayServeReads({ ok: true, dbWritable: true, replication: { healthy: false } }), false);
  assert.equal(api.cmoMayServeReads({ ok: true, dbWritable: true, replication: { healthy: true, lagSeconds: 9999 } }), false);
  assert.equal(api.cmoMayServeReads({ ok: true, dbWritable: true, replication: { healthy: true, lagSeconds: 12 } }), true);
});

test("CMO read-through returns null while gate is closed (no split reads)", async () => {
  const { api } = load();
  let calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return { ok: true, json: async () => ({ ok: true, dbWritable: true, online: 0 }) };
  };
  const data = await api.fetchCmoReadIfReplicated("/fluxsocial/stats", fetchImpl);
  assert.equal(data, null);
  assert.equal(calls.length, 1); // health probe only, never the data path
  assert.match(calls[0], /\/health$/);
});

test("clear state drops caches and queued writes (sign-out)", () => {
  const { api } = load();
  api.writeReadCache("rooms:hot", [1]);
  api.enqueueOutbox({ key: "a", method: "POST", path: "/a", body: {} });
  api.markBackendDegraded();
  api.clearFluxFallbackState();
  assert.equal(api.readReadCache("rooms:hot", 60_000), null);
  assert.equal(api.readOutbox().length, 0);
  assert.equal(api.getDegradedState().degraded, false);
});
