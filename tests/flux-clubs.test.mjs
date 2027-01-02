import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

function loadClubs({ fetchImpl, guardImpl } = {}) {
  const source = readFileSync("src/services/game-clubs.ts", "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  const guardCalls = [];
  runInNewContext(outputText, {
    exports,
    console,
    URL,
    URLSearchParams,
    FormData,
    File,
    AbortSignal,
    fetch: fetchImpl,
    require: (id) => {
      if (id === "@/services/fluxrec-pairing") {
        return {
          getFluxRecApiBase: () => "https://accounts.example.test",
          readStoredFluxToken: () => "session-token",
        };
      }
      if (id === "@/lib/automod") return { assertContentAllowed: () => undefined };
      if (id === "@/lib/image-guard") {
        return {
          assertGalleryImageAllowed: async (file, surface) => {
            guardCalls.push(surface);
            if (guardImpl) await guardImpl(file, surface);
          },
        };
      }
      throw new Error(`unstubbed import ${id}`);
    },
  });
  return { exports, guardCalls };
}

const club = (Name, username) => ({
  ClubId: 1,
  Name,
  owner: username ? { accountId: 1, username, displayName: username, profileImageUrl: null } : null,
});

test("probe clubs are filtered, real clubs are not", () => {
  const { exports } = loadClubs();
  for (const name of ["NotifRootClubb0c888", "NotifStillClub3fa11b", "NotifProbeClub", "NotifFix6cdeff"]) {
    assert.equal(exports.isProbeClub(club(name, "NotifRootb0c8880")), true, name);
    assert.equal(exports.isProbeClub(club(name, null)), true, `${name} ownerless`);
  }
  assert.equal(exports.isProbeClub(club("Ripo Team", "Ripo6000")), false);
  assert.equal(exports.isProbeClub(club("SDAD", "FluxRec")), false);
  // A real player who happens to pick a probe-shaped name is not hidden.
  assert.equal(exports.isProbeClub(club("NotifProbeClub", "RealPlayer")), false);
  assert.equal(exports.isProbeClub(club("Notification Fans", "NotifFan")), false);
});

test("listClubs drops probes and adjusts the total", async () => {
  const payload = {
    clubs: [club("Ripo Team", "Ripo6000"), club("NotifProbeClub", "NotifProbed6a0720")],
    totalClubs: 6,
    me: null,
  };
  const { exports } = loadClubs({
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => payload }),
  });
  const result = await exports.listClubs();
  assert.equal(result.clubs.length, 1);
  assert.equal(result.clubs[0].Name, "Ripo Team");
  assert.equal(result.totalClubs, 5);
});

test("club image upload runs the guard, then falls back on accounts 503", async () => {
  const calls = [];
  const { exports, guardCalls } = loadClubs({
    fetchImpl: async (url, init) => {
      calls.push({ url, meta: init.body.get?.("imgMeta") ?? null });
      if (url.includes("/fluxsocial/clubs/image")) {
        return { ok: false, status: 503, json: async () => ({ error: "not configured" }) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ ImageName: "none/2027-01-02/abc.jpg", SavedImageId: 9 }),
      };
    },
  });
  const file = new File(["x"], "club.jpg", { type: "image/jpeg" });
  const uploaded = await exports.uploadClubImage(file);
  assert.deepEqual(guardCalls, ["club"]);
  assert.equal(calls.length, 2);
  assert.match(calls[1].url, /api\.ripo-ripoteam\.workers\.dev\/api\/images\/v4\/uploadsaved$/);
  assert.deepEqual(JSON.parse(calls[1].meta), { savedImageType: 0, accessibility: 0 });
  assert.equal(uploaded.imageName, "none/2027-01-02/abc.jpg");
  assert.equal(uploaded.imageUrl, "https://img.ripo-ripoteam.workers.dev/none/2027-01-02/abc.jpg");
});

test("guard rejection stops the upload before any request", async () => {
  let fetched = false;
  const { exports } = loadClubs({
    fetchImpl: async () => {
      fetched = true;
      throw new Error("must not fetch");
    },
    guardImpl: async () => {
      throw new Error("That image can't be posted here.");
    },
  });
  const file = new File(["x"], "club.jpg", { type: "image/jpeg" });
  await assert.rejects(() => exports.uploadClubImage(file), /can't be posted/);
  assert.equal(fetched, false);
});

test("non-503 upload errors do not fall back", async () => {
  const calls = [];
  const { exports } = loadClubs({
    fetchImpl: async (url) => {
      calls.push(url);
      return { ok: false, status: 401, json: async () => ({ error: "Sign in" }) };
    },
  });
  const file = new File(["x"], "club.jpg", { type: "image/jpeg" });
  await assert.rejects(() => exports.uploadClubImage(file), /Sign in/);
  assert.equal(calls.length, 1);
});
