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

test("CMO gate: ok + dbWritable only, replication health does not gate", () => {
  const { api } = load();
  assert.equal(api.cmoMayServeReads({ ok: true, dbWritable: true, online: 0 }), true);
  // Relay upstream_error while Cloudflare D1 is capped must not block reads.
  assert.equal(api.cmoMayServeReads({ ok: true, dbWritable: true, replication: { healthy: false } }), true);
  assert.equal(api.cmoMayServeReads({ ok: true, dbWritable: true, replication: { healthy: true, lagSeconds: 9999 } }), true);
  assert.equal(api.cmoMayServeReads(null), false);
  assert.equal(api.cmoMayServeReads({ ok: false, dbWritable: true }), false);
  assert.equal(api.cmoMayServeReads({ ok: true, dbWritable: false }), false);
  assert.equal(api.cmoMayServeReads({ ok: true }), false);
});

test("CMO allowlist: backup reads only, economy and writes stay Cloudflare", () => {
  const { api } = load();
  for (const path of [
    "/fluxsocial/stats",
    "/fluxsocial/rooms/public?take=100",
    "/fluxsocial/creators/public?ids=1,2",
    "/fluxsocial/profile/public/42",
    "/fluxsocial/photos/public/42",
    "/fluxsocial/photo/abc-123",
    "/fluxsocial/rooms",
    "/fluxsocial/photos",
    "/fluxsocial/me",
    "/fluxsocial/status",
    "/fluxsocial/privacy",
    "/fluxsocial/presence",
  ]) {
    assert.equal(api.isCmoReadPath(path), true, path);
  }
  for (const path of [
    "/rooms",
    "/fluxsocial/shop",
    "/fluxsocial/shop/purchase",
    "/fluxsocial/tokens/public/42",
    "/fluxsocial/exchange",
    "/fluxsocial/link-credentials",
    "/fluxsocial/unlink",
    "/fluxsocial/signup",
    "/fluxsocial/photos/42",
    "/fluxsocial/profile/public",
    "/fluxsocial/profile/public/42/extra",
    "/api/presence/online",
  ]) {
    assert.equal(api.isCmoReadPath(path), false, path);
  }
});

test("CMO read: health gate closed or path blocked means no data call", async () => {
  const { api } = load();
  let calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return { ok: true, json: async () => ({ ok: true, dbWritable: false }) };
  };
  assert.equal(await api.fetchCmoRead("/fluxsocial/stats", { fetchImpl }), null);
  assert.equal(calls.length, 1); // health probe only
  assert.match(calls[0], /\/health$/);
  calls = [];
  assert.equal(await api.fetchCmoRead("/fluxsocial/shop", { fetchImpl }), null);
  assert.equal(calls.length, 0); // allowlist rejects before any network
});

test("CMO read serves with token, marks degraded source cmo, CF health clears", async () => {
  const { api, map } = load();
  const health = { ok: true, dbWritable: true, replication: { healthy: false } };
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push([url, init]);
    return url.endsWith("/health")
      ? { ok: true, status: 200, json: async () => health }
      : { ok: true, status: 200, json: async () => ({ rooms: [{ roomId: 2 }] }) };
  };
  const data = await api.fetchCmoRead("/fluxsocial/rooms", {
    token: "session-token",
    fetchImpl,
  });
  assert.equal(data.rooms[0].roomId, 2);
  assert.equal(seen[1][0], "https://vm-server.madebycmo.com/fluxsocial/rooms");
  assert.equal(seen[1][1].headers.Authorization, "Bearer session-token");
  const state = api.getDegradedState();
  assert.equal(state.degraded, true);
  assert.equal(state.source, "cmo");
  // Persisted, not just in memory.
  assert.equal(JSON.parse(map.get("fluxrec.degraded.v1")).source, "cmo");
  // A later cache mark in the same outage must not relabel the source.
  api.markBackendDegraded();
  assert.equal(api.getDegradedState().source, "cmo");
  // Only a healthy Cloudflare answer clears it.
  api.markBackendHealthy();
  assert.equal(api.getDegradedState().degraded, false);
  assert.equal(api.getDegradedState().source, null);
});

test("CMO 401 and failed validation are misses that do not mark degraded", async () => {
  const { api } = load();
  const health = { ok: true, dbWritable: true };
  const unauthorized = async (url) =>
    url.endsWith("/health")
      ? { ok: true, status: 200, json: async () => health }
      : { ok: false, status: 401, json: async () => ({}) };
  const result = await api.fetchCmoReadResult("/fluxsocial/me", {
    token: "dead",
    fetchImpl: unauthorized,
  });
  assert.equal(result.status, 401);
  assert.equal(result.data, null);
  assert.equal(api.getDegradedState().degraded, false);

  const empty = async (url) =>
    url.endsWith("/health")
      ? { ok: true, status: 200, json: async () => health }
      : { ok: true, status: 200, json: async () => ({ rooms: [] }) };
  const rejected = await api.fetchCmoRead("/fluxsocial/rooms/public?take=100", {
    validate: (d) => d.rooms.length > 0,
    fetchImpl: empty,
  });
  assert.equal(rejected, null);
  assert.equal(api.getDegradedState().degraded, false);
});

test("degraded source: cache default and legacy numeric format", () => {
  const { api, map } = load();
  api.markBackendDegraded();
  assert.equal(api.getDegradedState().source, "cache");
  api.markBackendHealthy();
  map.set("fluxrec.degraded.v1", String(Date.now() + 60_000));
  assert.equal(api.getDegradedState().degraded, true);
  assert.equal(api.getDegradedState().source, "cache");
});

test("CMO seeded read compat: stats on madebycmo, everything else gated", async () => {
  const { api } = load();
  assert.equal(api.getCmoApiBase(), "https://vm-server.madebycmo.com");
  const health = { ok: true, dbWritable: true, replication: { origin: "vm", appliedEvents: 0 } };
  assert.equal(api.cmoMayServeSeededRead(health, "/fluxsocial/stats"), true);
  assert.equal(api.cmoMayServeSeededRead(health, "/fluxsocial/rooms/public?take=100"), true);
  assert.equal(api.cmoMayServeSeededRead(health, "/rooms"), false);
  assert.equal(api.cmoMayServeSeededRead(health, "/api/presence/online"), false);
  assert.equal(api.cmoMayServeSeededRead(null, "/fluxsocial/stats"), false);
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return url.endsWith("/health")
      ? { ok: true, status: 200, json: async () => health }
      : { ok: true, status: 200, json: async () => ({ playersOnline: 0, accounts: 210 }) };
  };
  const stats = await api.fetchCmoSeededRead("/fluxsocial/stats", fetchImpl);
  assert.equal(stats.accounts, 210);
  assert.match(calls[1], /^https:\/\/vm-server\.madebycmo\.com\/fluxsocial\/stats$/);
  assert.equal(await api.fetchCmoSeededRead("/rooms", fetchImpl), null);
  // Legacy name still works and uses the new gate.
  const again = await api.fetchCmoReadIfReplicated("/fluxsocial/stats", fetchImpl);
  assert.equal(again.accounts, 210);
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
