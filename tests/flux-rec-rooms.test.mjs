import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync("src/data/flux-rec-rooms.ts", "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
function load(fetch) {
  const exports = {};
  runInNewContext(outputText, {
    exports, fetch, AbortController,
    window: { setTimeout, clearTimeout },
    require: () => ({ getFluxRecApiBase: () => "" }),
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
    assert.equal(url, "https://rooms.ripo-ripoteam.workers.dev/rooms/hot?view=web");
    return { ok: true, json: async () => ({ Results: [card], TotalResults: 1 }) };
  })();
  assert.deepEqual(JSON.parse(JSON.stringify(rooms)), [{
    id: "2", roomId: 2, name: "RecCenter", description: "A social hub",
    imageUrl: "https://img.ripo-ripoteam.workers.dev/RecCenter.jpg",
    maxPlayers: 12, isRRO: true, tags: ["base"], visits: 123, cheers: 2, favorites: 3,
  }]);
});

test("malformed cards cannot discard valid neighbors or crash the page", async () => {
  const rooms = await load(async () => ({ ok: true, json: async () => ({ Results: [
    null, {}, { ...card, Tags: [null] }, { ...card, Stats: [] }, card,
  ] }) }))();
  assert.equal(rooms.length, 1);
  assert.equal(rooms[0].roomId, 2);
});

test("unavailable, invalid, and failed feeds safely return an empty list", async () => {
  for (const fetch of [
    async () => ({ ok: false }),
    async () => ({ ok: true, json: async () => null }),
    async () => ({ ok: true, json: async () => ({ Results: {} }) }),
    async () => ({ ok: true, json: async () => { throw new SyntaxError(); } }),
    async () => { throw new Error("network failure"); },
  ]) {
    assert.equal((await load(fetch)()).length, 0);
  }
});
