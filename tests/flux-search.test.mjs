import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

function loadModule(path, stubs = {}) {
  const source = readFileSync(path, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  runInNewContext(outputText, {
    exports,
    console,
    process: { env: {} },
    require: (id) => {
      if (id in stubs) return stubs[id];
      throw new Error(`unstubbed import ${id}`);
    },
  });
  return exports;
}

// VM-realm arrays fail deepStrictEqual prototype checks; compare as JSON.
const eq = (actual, expected) =>
  assert.equal(JSON.stringify(actual), JSON.stringify(expected));

const gameAccounts = loadModule("src/services/game-accounts.ts", {
  "@/services/flux-fallback": { fetchCmoRead: async () => null },
  "@/services/fluxrec-pairing": {
    getFluxRecApiBase: () => "https://accounts.example.test",
    gameAvatarUrl: (image) =>
      image && !/defaultprofileimage/i.test(image)
        ? `https://img.example.test/${image}`
        : null,
  },
});

// Real-shaped /account/search payload (public DTO fields only).
const RIPO = {
  accountId: 1,
  username: "Ripo6000",
  displayName: "Ripo6000",
  profileImage: "profile/2026/ripo.jpg",
  bannerImage: "",
  isJunior: false,
  isDeveloper: true,
  isModerator: false,
  createdAt: "2026-12-20T12:00:00.000Z",
};
const RIPLEY = {
  accountId: 42,
  username: "Ripley",
  displayName: "Ripley",
  profileImage: "DefaultProfileImage.jpg",
  createdAt: "2027-01-01T00:00:00.000Z",
};

test("partial 'Ripo' prefix-matches Ripo6000 (case-insensitive)", () => {
  const ranked = gameAccounts.rankGameAccounts("Ripo", [RIPLEY, RIPO]);
  eq(
    ranked.map((a) => a.username),
    ["Ripo6000"]
  );
  assert.equal(gameAccounts.rankGameAccounts("ripo", [RIPO]).length, 1);
  assert.equal(gameAccounts.rankGameAccounts("@Ripo", [RIPO]).length, 1);
});

test("exact 'ripo6000' scores above every prefix match", () => {
  assert.equal(gameAccounts.scoreGameAccount("ripo6000", RIPO), 1000);
  assert.ok(
    gameAccounts.scoreGameAccount("ripo", RIPO) <
      gameAccounts.scoreGameAccount("ripo6000", RIPO)
  );
  const ranked = gameAccounts.rankGameAccounts("ripo6000", [
    { ...RIPO, accountId: 9, username: "Ripo60001" },
    RIPO,
  ]);
  assert.equal(ranked[0].username, "Ripo6000");
});

test("nonsense and non-prefix text match nothing (no fake substring)", () => {
  eq(gameAccounts.rankGameAccounts("zzzzqq", [RIPO, RIPLEY]), []);
  // Server search is prefix-only: "6000" must not pretend to match.
  eq(gameAccounts.rankGameAccounts("6000", [RIPO]), []);
  assert.equal(gameAccounts.normalizeGameSearchQuery("Ripo 6000"), "");
  assert.equal(gameAccounts.normalizeGameSearchQuery("r"), "");
  eq(gameAccounts.rankGameAccounts("Ripo", null), []);
  eq(gameAccounts.rankGameAccounts("Ripo", [{ username: "RipoX" }]), []);
});

test("rank dedupes by username and keeps real avatar only", () => {
  const ranked = gameAccounts.rankGameAccounts("rip", [RIPO, RIPO, RIPLEY]);
  eq(
    ranked.map((a) => a.username),
    ["Ripley", "Ripo6000"]
  );
  assert.equal(
    gameAccounts.gameAccountAvatarUrl(RIPO),
    "https://img.example.test/profile/2026/ripo.jpg"
  );
  assert.equal(gameAccounts.gameAccountAvatarUrl(RIPLEY), null);
});

const fluxSearch = loadModule("src/services/flux-search.ts", {
  "firebase/firestore": {
    collection: () => ({}),
    getDocs: async () => ({ docs: [] }),
    limit: () => ({}),
    orderBy: () => ({}),
    query: () => ({}),
  },
  "@/lib/firebase": { db: {} },
  "@/lib/routes": {
    clubPath: (id) => `/club?clubId=${id}`,
    postPath: (id) => `/post?postId=${id}`,
    profilePath: (username) => `/profile?username=${encodeURIComponent(username)}`,
  },
  "@/services/users": {
    getUser: async () => null,
    getUserByUsername: async () => null,
    getUsersByIds: async () => new Map(),
    isGameOnlyUid: (uid) => uid.startsWith("game:"),
    searchSocialProfilesByUsernamePrefix: async () => [],
  },
  "@/services/game-accounts": gameAccounts,
  "@/services/game-clubs": { listClubs: async () => ({ clubs: [] }) },
});

const socialRipo = {
  id: "firebase-uid-1",
  kind: "person",
  type: "user",
  title: "Ripo6000",
  subtitle: "@Ripo6000",
  description: "Flux Rec dev",
  imageUrl: null,
  href: "/profile?username=Ripo6000",
  score: 120,
  meta: "10 followers",
  source: "social",
};

test("merge: linked player appears once, social row + game avatar", () => {
  const merged = fluxSearch.mergePeopleResults("Ripo", [socialRipo], [RIPO]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, "firebase-uid-1");
  assert.equal(merged[0].meta, "10 followers");
  assert.equal(merged[0].imageUrl, "https://img.example.test/profile/2026/ripo.jpg");
  assert.equal(merged[0].gameAccountId, 1);
});

test("merge: game-only account appears, labelled, links to profile", () => {
  const merged = fluxSearch.mergePeopleResults("Ripo", [], [RIPO]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].source, "game");
  assert.equal(merged[0].meta, "Flux Rec player");
  assert.equal(merged[0].href, "/profile?username=Ripo6000");
  assert.equal(merged[0].subtitle, "@Ripo6000");
});

test("merge: exact beats partial, nonsense stays empty", () => {
  const exact = fluxSearch.mergePeopleResults("ripo6000", [], [RIPO]);
  assert.equal(exact[0].score, 1000);
  eq(fluxSearch.mergePeopleResults("zzzzqq", [], [RIPO, RIPLEY]), []);
  eq(fluxSearch.mergePeopleResults("Ripo", [], []), []);
});

test("CMO allowlist includes the public account search read", () => {
  const fallback = loadModule("src/services/flux-fallback.ts");
  assert.equal(fallback.isCmoReadPath("/account/search?name=Ripo"), true);
  assert.equal(fallback.isCmoReadPath("/account/me"), false);
});
