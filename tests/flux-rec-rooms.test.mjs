import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync("src/data/flux-rec-rooms.ts", "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
function load(fetch, cache = new Map(), opts = {}) {
  const exports = {};
  const fallback = {
    enqueueOutbox: () => {},
    fetchCmoRead: opts.fetchCmoRead ?? (async () => null),
    fetchCmoReadResult:
      opts.fetchCmoReadResult ?? (async () => ({ status: null, data: null })),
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
      id.includes("flux-fallback")
        ? fallback
        : {
            getFluxRecApiBase: () => opts.base ?? "",
            // Mirrors fluxrec-pairing.gameAvatarUrl: exact game picture,
            // placeholder default resolves to null.
            gameAvatarUrl: (profileImage) => {
              const value = profileImage?.trim();
              if (!value || /^defaultprofileimage\./i.test(value) || /^rec[a-z]+$/i.test(value))
                return null;
              return value.startsWith("http")
                ? value
                : `https://img.ripo-ripoteam.workers.dev/${value.replace(/^\/+/, "")}`;
            },
          },
  });
  return exports;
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
  }).fetchFluxRecRooms();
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
  ] }) })).fetchFluxRecRooms();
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
    assert.equal(await load(fetch).fetchFluxRecRooms(), null);
  }
  // Cloudflare quota (429/1027): last good list shows instead of empty.
  const cache = new Map();
  const live = await load(
    async () => ({ ok: true, json: async () => ({ Results: [card] }) }), cache
  ).fetchFluxRecRooms();
  assert.equal(live.length, 1);
  const stale = await load(async () => ({ ok: false, status: 429 }), cache).fetchFluxRecRooms();
  assert.equal(stale.length, 1);
  assert.equal(stale[0].name, "RecCenter");
});

test("public rooms: Cloudflare first, CMO fallback with creator enrichment", async () => {
  let cfCalls = 0;
  const api = load(
    async () => { cfCalls++; throw new Error("Cloudflare down"); },
    new Map(),
    {
      fetchCmoRead: async (path) => {
        if (path.startsWith("/fluxsocial/rooms/public")) {
          return { rooms: [{ roomId: 7, name: "Backup Room", creatorAccountId: 42, visits: 5 }] };
        }
        if (path.startsWith("/fluxsocial/creators/public")) {
          return { creators: [{ accountId: 42, username: "maker", displayName: "Maker", profileImage: "maker.png" }] };
        }
        return null;
      },
    }
  );
  const rooms = await api.fetchFluxRecRooms();
  assert.equal(cfCalls, 1); // CF tried first, CMO serves on failure
  assert.equal(rooms.length, 1);
  assert.equal(rooms[0].name, "Backup Room");
  assert.equal(rooms[0].visits, 5);
  assert.equal(rooms[0].creatorName, "Maker");
  assert.equal(rooms[0].creatorAvatarUrl, "https://img.ripo-ripoteam.workers.dev/maker.png");
});

test("public rooms: empty CMO list falls through to Cloudflare", async () => {
  const api = load(
    async () => ({ ok: true, json: async () => ({ Results: [card] }) }),
    new Map(),
    {
      // Real fetchCmoRead rejects empty lists via validate; simulate the miss.
      fetchCmoRead: async (path, opts) => {
        const data = { rooms: [] };
        return opts?.validate && !opts.validate(data) ? null : data;
      },
    }
  );
  const rooms = await api.fetchFluxRecRooms();
  assert.equal(rooms.length, 1);
  assert.equal(rooms[0].name, "RecCenter");
});

test("linked rooms: CMO 401 falls to Cloudflare, 401 from both is null not cache", async () => {
  const cache = new Map([["authed:tag:/fluxsocial/rooms", { rooms: [{ roomId: 1, name: "Cached" }] }]]);
  const cmo401 = async () => ({ status: 401, data: null });
  const cfOk = load(
    async () => ({ ok: true, json: async () => ({ rooms: [{ roomId: 3, name: "Live Room" }] }) }),
    cache,
    { base: "https://cf.example", fetchCmoReadResult: cmo401 }
  );
  const rooms = await cfOk.fetchLinkedRooms("token");
  assert.equal(rooms[0].name, "Live Room");

  const both401 = load(
    async () => ({ ok: false, status: 401 }),
    cache,
    { base: "https://cf.example", fetchCmoReadResult: cmo401 }
  );
  assert.deepEqual(JSON.parse(JSON.stringify(await both401.fetchLinkedRooms("token"))), []);
});

test("linked photos and public reads serve from CMO; shop stays Cloudflare", async () => {
  const cmoPaths = [];
  const api = load(
    async (url) => {
      assert.match(url, /\/fluxsocial\/shop$/);
      return { ok: true, json: async () => ({ tokens: 10, hasPlus: false, plusUntil: null, plusPrice: null, items: [] }) };
    },
    new Map(),
    {
      base: "https://cf.example",
      fetchCmoReadResult: async (path) => {
        cmoPaths.push(path);
        return { status: 200, data: { photos: [{ imageId: 9, url: "https://img.example/p.jpg", visibility: "private" }] } };
      },
      fetchCmoRead: async (path) => {
        cmoPaths.push(path);
        if (path.startsWith("/fluxsocial/photos/public/")) {
          return { photos: [{ imageId: 10, url: "https://img.example/q.jpg", visibility: "public" }] };
        }
        if (path.startsWith("/fluxsocial/profile/public/")) {
          return { account: { username: "maker" }, level: 12, xp: 340, friendCount: 4, roomCount: 2 };
        }
        if (path === "/fluxsocial/stats") return { playersOnline: 3, accounts: 210 };
        return null;
      },
    }
  );
  const linked = await api.fetchLinkedPhotos("token");
  assert.equal(linked[0].id, "9");
  const pub = await api.fetchPublicPhotos(42);
  assert.equal(pub[0].id, "10");
  assert.equal(pub[0].visibility, "public");
  const stats = await api.fetchPublicGameStats(42);
  assert.deepEqual(JSON.parse(JSON.stringify(stats)), { level: 12, xp: 340, friendCount: 4, roomCount: 2 });
  assert.equal((await api.fetchFluxRecStats()).accounts, 210);
  const shop = await api.fetchShop("token");
  assert.equal(shop.tokens, 10);
  assert.equal(cmoPaths.some((p) => p.includes("shop")), false);
});
