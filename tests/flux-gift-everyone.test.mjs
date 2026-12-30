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

/** Load fluxrec-admin with stubbed localStorage/fetch (same harness as
 *  flux-admin-cmo.test.mjs) so the gift request shape can be driven. */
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
  return { admin };
}

const jsonRes = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

test("giftEveryone preview sends dry_run and no confirm/key", async () => {
  const calls = [];
  const { admin } = load(async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return jsonRes(200, { success: true, dryRun: true, accounts: 246, totalTokens: 246000 });
  });
  const data = await admin.giftEveryone({ kind: "tokens", amount: 1000, dryRun: true });
  assert.equal(data.accounts, 246);
  assert.match(calls[0].url, /\/api\/admin\/v1\/gift\/everyone$/);
  assert.deepEqual(calls[0].body, { kind: "tokens", amount: 1000, dry_run: true });
});

test("giftEveryone real Plus run sends confirm, idempotency key and duration_months only", async () => {
  const calls = [];
  const { admin } = load(async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return jsonRes(200, { success: true, dryRun: false, duplicate: false, accounts: 246 });
  });
  await admin.giftEveryone({
    kind: "plus",
    durationMonths: 1,
    dryRun: false,
    confirm: "GIFT EVERYONE",
    idempotencyKey: "gift-test-1234",
  });
  assert.deepEqual(calls[0].body, {
    kind: "plus",
    duration_months: 1,
    dry_run: false,
    confirm: "GIFT EVERYONE",
    idempotency_key: "gift-test-1234",
  });
});

test("admin panel gates the real gift behind preview + typed confirm", () => {
  const panel = readFileSync("src/components/admin/fluxrec-admin-panel.tsx", "utf8");
  assert.match(panel, /Gift everyone/);
  assert.match(panel, /Preview — count accounts/);
  assert.match(panel, /confirmText !== "GIFT EVERYONE"/);
  assert.match(panel, /<GiftEveryoneManager \/>/);
  // Changing the size clears the preview/confirm so a stale count can't be gifted.
  assert.match(panel, /const resetGate = \(\) => \{ setPreview\(null\); setConfirmText\(""\); \}/);
});
