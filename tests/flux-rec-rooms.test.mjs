import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync("src/data/flux-rec-rooms.ts", "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
function load(fetch, cache = new Map()) {
  const exports = {};
  const fallback = {
    enqueueOutbox: () => {},
    fetchCmoReadIfReplicated: async () => null,
    isBackendUnavailableStatus: (s) => s === 429 || s >= 500,
    markBackendDegraded: () => {},
    markBackendHealthy: () => {},
    readReadCache: (key) => cache.get(key) ?? null,
    tokenCacheTag: () => "tag",
    writeReadCache: (key, data) => cache.set(key, data),
  };
  runInNewContext(outputText, {
    exports, fetch, AbortController,
    window: { setTimeout, clearTimeout },
    require: (id) =>
      id.includes("flux-fallback") ? fallback : { getFluxRecApiBase: () => "" },
  });
  return exports.fetchFluxRecRooms;
}
const card = {
  RoomId: 2, Name: "RecCenter", Description: "A social hub",
  ImageName: "RecCenter.jpg", MaxPlayers: 12, IsRRO: true,
  Tags: [{ Tag: "base", Type: 0 }, { Tag: "rro", Type: 2 }],
  Stats: { VisitCount: 123, CheerCount: 2, FavoriteCount: 3 },
};

test("requests the slim view and preserves room card data", async () => {
  const rooms = await load(async (url) => {
    assert.equal(url, "https://rooms.ripo-ripoteam.workers.dev/rooms/hot?view=web&take=100");
    return { ok: true, json: async () => ({ Results: [card], TotalResults: 1 }) };
  })();
  assert.deepEqual(JSON.parse(JSON.stringify(rooms)), [{
    id: "2", roomId: 2, name: "RecCenter", description: "A social hub",
    imageUrl: "https://img.ripo-ripoteam.workers.dev/RecCenter.jpg",
    maxPlayers: 12, isRRO: true, tags: ["base"], visits: 123, cheers: 2, favorites: 3,
    creatorAccountId: null, creatorName: null, creatorAvatarUrl: null, isPrivate: false,
  }]);
});

test("malformed cards cannot discard valid neighbors or crash the page", async () => {
  const rooms = await load(async () => ({ ok: true, json: async () => ({ Results: [
    null, {}, { ...card, Tags: [null] }, { ...card, Stats: [] }, card,
  ] }) }))();
  assert.equal(rooms.length, 1);
  assert.equal(rooms[0].roomId, 2);
});

test("unavailable feeds return null with no cache, saved rooms on 429", async () => {
  for (const fetch of [
    async () => ({ ok: false, status: 429 }),
    async () => ({ ok: true, json: async () => null }),
    async () => ({ ok: true, json: async () => ({ Results: {} }) }),
    async () => ({ ok: true, json: async () => { throw new SyntaxError(); } }),
    async () => { throw new Error("network failure"); },
  ]) {
    assert.equal(await load(fetch)(), null);
  }
  // Cloudflare quota (429/1027): last good list shows instead of empty.
  const cache = new Map();
  const live = await load(
    async () => ({ ok: true, json: async () => ({ Results: [card] }) }), cache
  )();
  assert.equal(live.length, 1);
  const stale = await load(async () => ({ ok: false, status: 429 }), cache)();
  assert.equal(stale.length, 1);
  assert.equal(stale[0].name, "RecCenter");
});
