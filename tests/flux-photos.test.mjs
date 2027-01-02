import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

function loadTs(path, requireImpl = () => ({})) {
  const source = readFileSync(path, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  runInNewContext(outputText, {
    exports,
    fetch: async () => ({ ok: false }),
    AbortController,
    URL,
    window: { setTimeout, clearTimeout },
    require: requireImpl,
  });
  return exports;
}

const photoUrl = loadTs("src/lib/photo-url.ts");
const IMG =
  "https://img.ripo-ripoteam.workers.dev/sharecamera/2026-12-31/abc.jpg";

test("bare game photo URL gets an explicit width (bare = 512px tile)", () => {
  assert.equal(photoUrl.photoVariant(IMG, 2048), `${IMG}?width=2048`);
  assert.equal(photoUrl.photoFullUrl(IMG), `${IMG}?width=3840`);
  assert.equal(
    photoUrl.photoSrcSet(IMG, [512, 1024]),
    `${IMG}?width=512 512w, ${IMG}?width=1024 1024w`
  );
});

test("existing width param is replaced, not duplicated", () => {
  assert.equal(
    photoUrl.photoVariant(`${IMG}?width=512`, 1024),
    `${IMG}?width=1024`
  );
});

test("non-game URLs pass through untouched", () => {
  const fb = "https://firebasestorage.googleapis.com/v0/b/x/o/y.webp?alt=media";
  assert.equal(photoUrl.photoVariant(fb, 2048), fb);
  assert.equal(photoUrl.photoSrcSet(fb, [512]), "");
  assert.equal(photoUrl.photoVariant("/game-thumbs/RecCenter.png", 512), "/game-thumbs/RecCenter.png");
});

const rooms = loadTs("src/data/flux-rec-rooms.ts", (id) =>
  id.includes("flux-fallback")
    ? {
        enqueueOutbox: () => {},
        fetchCmoRead: async () => null,
        fetchCmoReadResult: async () => ({ status: null, data: null }),
        isBackendUnavailableStatus: () => false,
        markBackendDegraded: () => {},
        markBackendHealthy: () => {},
        readReadCache: () => null,
        tokenCacheTag: () => "tag",
        writeReadCache: () => {},
      }
    : { getFluxRecApiBase: () => "", gameAvatarUrl: (v) => v ?? null }
);

test("resolveGameImage expands bare keys, leaves URLs alone", () => {
  assert.equal(
    rooms.resolveGameImage("sharecamera/2026-12-31/abc.jpg"),
    IMG.replace("abc.jpg", "abc.jpg")
  );
  assert.equal(rooms.resolveGameImage(IMG), IMG);
  assert.equal(rooms.resolveGameImage(""), null);
  assert.equal(rooms.resolveGameImage(null), null);
});
