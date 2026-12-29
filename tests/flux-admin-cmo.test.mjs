import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

function transpile(path) {
  return ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
}

/** Load flux-fallback + fluxrec-pairing + fluxrec-admin with stubbed
 *  localStorage/fetch so the admin CMO fallback can be driven end to end. */
function load(fetchImpl) {
  const map = new Map([["fluxrec.link.token", "session-token"]]);
  const localStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    key: (i) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
  };
  const sandbox = {
    console,
    Event: class { constructor(type) { this.type = type; } },
    process: { env: {} },
    window: { localStorage, dispatchEvent: () => true },
    fetch: fetchImpl,
    AbortSignal,
    FormData: globalThis.FormData,
    setTimeout,
    clearTimeout,
    URL,
    TextEncoder,
    crypto: globalThis.crypto,
    btoa: globalThis.btoa,
  };
  const loadModule = (path, requireStub) => {
    const exports = {};
    runInNewContext(transpile(path), { ...sandbox, exports, require: requireStub });
    return exports;
  };
  const fallback = loadModule("src/services/flux-fallback.ts", () => ({}));
  const pairing = loadModule("src/services/fluxrec-pairing.ts", () => fallback);
  const admin = loadModule("src/services/fluxrec-admin.ts", (name) =>
    name.includes("flux-fallback") ? fallback : pairing
  );
  return { fallback, pairing, admin, map };
}

const jsonRes = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

test("exact game profile picture: avatar/camera keys render, placeholder does not", () => {
  const { pairing } = load(async () => jsonRes(200, {}));
  // Avatar render + camera picture, exactly as the game stores them.
  assert.equal(
    pairing.gameAvatarUrl("profile/2026-12-25/abc-123.jpg"),
    "https://img.ripo-ripoteam.workers.dev/profile/2026-12-25/abc-123.jpg"
  );
  assert.equal(
    pairing.gameAvatarUrl("/sharecamera/2026-12-25/xyz.png"),
    "https://img.ripo-ripoteam.workers.dev/sharecamera/2026-12-25/xyz.png"
  );
  assert.equal(
    pairing.gameAvatarUrl("https://img.ripo-ripoteam.workers.dev/profile/a.jpg"),
    "https://img.ripo-ripoteam.workers.dev/profile/a.jpg"
  );
  // New-account placeholder + client presets are a 1x1 blank: no picture.
  for (const placeholder of [
    "DefaultProfileImage.jpg",
    "recblue",
    "",
    null,
    undefined,
    "https://img.ripo-ripoteam.workers.dev/DefaultProfileImage.jpg",
  ]) {
    assert.equal(pairing.gameAvatarUrl(placeholder), null, String(placeholder));
    assert.equal(pairing.isDefaultGameProfileImage(placeholder), true, String(placeholder));
  }
  assert.equal(pairing.isDefaultGameProfileImage("profile/2026-12-25/a.jpg"), false);
  // CMO backup image route for when the Cloudflare img worker is capped.
  assert.equal(
    pairing.gameImageFallbackUrl("profile/2026-12-25/abc-123.jpg"),
    "https://vm-server.madebycmo.com/img/profile/2026-12-25/abc-123.jpg"
  );
  assert.equal(
    pairing.gameImageFallbackUrl(
      "https://img.ripo-ripoteam.workers.dev/sharecamera/2026-12-25/xyz.png"
    ),
    "https://vm-server.madebycmo.com/img/sharecamera/2026-12-25/xyz.png"
  );
  assert.equal(pairing.gameImageFallbackUrl("DefaultProfileImage.jpg"), null);
});

test("new accounts: Cloudflare quota 429 falls back to CMO with same token", async () => {
  const calls = [];
  const accounts = [
    { accountId: 9, username: "NewPlayer", profileImage: "profile/2026-12-25/a.jpg" },
  ];
  const { admin, fallback } = load(async (url, init) => {
    calls.push([url, init]);
    if (url.startsWith("https://api.ripo-ripoteam.workers.dev"))
      return jsonRes(429, { error: "quota" });
    return jsonRes(200, { total: 1, limit: 25, offset: 0, accounts });
  });
  const data = await admin.listNewGameAccounts(25, 0, "");
  assert.equal(data.accounts[0].profileImage, "profile/2026-12-25/a.jpg");
  assert.equal(calls.length, 2);
  assert.match(calls[0][0], /^https:\/\/api\.ripo-ripoteam\.workers\.dev\/api\/admin\/v1\/players\/new/);
  assert.match(calls[1][0], /^https:\/\/vm-server\.madebycmo\.com\/api\/admin\/v1\/players\/new/);
  assert.equal(calls[1][1].headers.Authorization, "Bearer session-token");
  // Silent backup: CMO serving live data raises no degraded popup.
  assert.equal(fallback.getDegradedState().degraded, false);
  assert.equal(fallback.cloudflareKnownDown(), true);
  // Next refresh goes CMO-first instead of re-hitting the CF 429.
  calls.length = 0;
  await admin.listNewGameAccounts(25, 0, "");
  assert.equal(calls.length, 1);
  assert.match(calls[0][0], /^https:\/\/vm-server\.madebycmo\.com\/api\/admin\/v1\/players\/new/);
});

test("admin GET: transient CMO network throw retries once, no unreachable error", async () => {
  let cmoCalls = 0;
  const { admin } = load(async (url) => {
    if (url.startsWith("https://api.ripo-ripoteam.workers.dev"))
      return jsonRes(429, { error: "quota" });
    cmoCalls++;
    if (cmoCalls === 1) throw new Error("network blip");
    return jsonRes(200, { total: 1, accounts: [{ accountId: 1, username: "A" }] });
  });
  const data = await admin.listNewGameAccounts(25, 0, "");
  assert.equal(data.accounts[0].username, "A");
  assert.equal(cmoCalls, 2);
});

test("admin write: Cloudflare 503 falls back to CMO, never queued locally", async () => {
  const calls = [];
  const { admin, fallback } = load(async (url, init) => {
    calls.push([url, init]);
    if (url.startsWith("https://api.ripo-ripoteam.workers.dev"))
      return jsonRes(503, { error: "down" });
    return jsonRes(200, { success: true });
  });
  await admin.banGamePlayer("Someone", "reason", 60, false);
  assert.equal(calls.length, 2);
  assert.match(calls[1][0], /madebycmo\.com\/api\/admin\/v1\/bans\/create$/);
  assert.equal(JSON.parse(calls[1][1].body).username, "Someone");
  assert.equal(fallback.readOutbox().length, 0);
});

test("admin GET: both backends down serves last-good cache", async () => {
  let down = false;
  const { admin } = load(async () => {
    if (down) throw new Error("network down");
    return jsonRes(200, { total: 1, accounts: [{ accountId: 1, username: "A" }] });
  });
  const first = await admin.listNewGameAccounts(25, 0, "");
  assert.equal(first.total, 1);
  down = true;
  const cached = await admin.listNewGameAccounts(25, 0, "");
  assert.equal(cached.accounts[0].username, "A");
});

test("cloud-play never falls back to CMO (must not start twice)", async () => {
  const calls = [];
  const { admin } = load(async (url) => {
    calls.push(url);
    return jsonRes(503, { error: "down" });
  });
  await assert.rejects(() => admin.startCloudPlay());
  assert.equal(calls.length, 1);
  assert.match(calls[0], /workers\.dev\/api\/admin\/v1\/cloud-play\/start$/);
});

test("CMO allowlist covers admin/mod reads, not admin writes as reads", () => {
  const { fallback } = load(async () => jsonRes(200, {}));
  for (const path of [
    "/api/admin/v1/players/new?limit=25&offset=0",
    "/api/admin/v1/players/search?q=a",
    "/api/admin/v1/players/detail?accountId=1",
    "/api/admin/v1/reports/list",
    "/api/admin/v1/announcements/list",
    "/api/mod/v1/me",
    "/api/mod/v1/reports/list",
  ]) {
    assert.equal(fallback.isCmoReadPath(path), true, path);
  }
  for (const path of [
    "/api/admin/v1/bans/create",
    "/api/admin/v1/tokens/grant",
    "/api/admin/v1/cloud-play/start",
  ]) {
    assert.equal(fallback.isCmoReadPath(path), false, path);
  }
});
