import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = process.cwd();
const source = (file) => readFileSync(join(root, file), "utf8");

import { resolveVerified, displayEmail } from "../src/lib/verified.ts";

test("verified decision table", () => {
  const cases = [
    [{}, false],
    // Business self-grant (the Edit profile toggle) never shows.
    [{ isVerified: true, verifiedType: "business", accountType: "business" }, false],
    // Premium purchase never shows.
    [{ isVerified: true, planTier: "premium" }, false],
    // Game-linked, game flag unknown: fail closed.
    [{ isVerified: true, gameAccountId: 5 }, false],
    // Game flag false beats any website flag (the false-badge bug).
    [{ isVerified: true, gameAccountId: 5, gameVerified: false }, false],
    // Game flag true shows even with no website flag.
    [{ gameAccountId: 5, gameVerified: true }, true],
    // Explicit admin grant shows, even on Premium.
    [{ isVerified: true, verifiedSource: "admin", planTier: "premium" }, true],
    [{ isVerified: true, verifiedSource: "creator" }, true],
    // Legacy plain grant still shows.
    [{ isVerified: true }, true],
    [{ isOwner: true }, true],
  ];
  for (const [input, expected] of cases) {
    assert.equal(resolveVerified(input), expected, JSON.stringify(input));
  }
  assert.equal(displayEmail("fluxrec-121@flux.sitey.my"), null);
  assert.equal(displayEmail("someone@example.com"), "someone@example.com");
});
test("verified check is admin/game grant only", () => {
  const verified = source("src/lib/verified.ts");
  // Game flag decides for game accounts, both ways.
  assert.match(verified, /gameVerified === true\) return true/);
  assert.match(verified, /gameVerified === false\) return false/);
  // Known self-grant shapes fail closed.
  assert.match(verified, /verifiedType === "business"\) return false/);
  assert.match(verified, /planTier === "premium"\) return false/);
  // Provenance required for game-linked profiles without a game flag.
  assert.match(verified, /ADMIN_SOURCES\.has/);
});

test("no self-grant paths write isVerified", () => {
  for (const file of [
    "src/app/(main)/settings/profile/page.tsx",
    "src/services/flux-platform.ts",
    "src/services/admin-platform.ts",
  ]) {
    assert.doesNotMatch(
      source(file),
      /isVerified:\s*true|isVerified\s*=\s*true/,
      `${file} must not grant verification`
    );
  }
  // Premium copy must not promise a verified badge.
  assert.doesNotMatch(source("src/services/flux-platform.ts"), /Verified Flux badge/);
  // Admin grant records provenance.
  assert.match(source("src/services/admin.ts"), /verifiedSource: isVerified \? "admin" : null/);
});

test("profile mapping fails closed and game heal applies the game flag", () => {
  const users = source("src/services/users.ts");
  assert.match(users, /isVerified: resolveVerified\(/);
  assert.match(users, /gameVerified: acct\.isVerified \?\? null/);
});

test("profile edit has upload-only photo, no animal picker, no Firebase copy", () => {
  const picker = source("src/components/profile/avatar-picker.tsx");
  assert.doesNotMatch(picker, /DEFAULT_AVATARS|Choose a look/);
  assert.match(picker, /Upload photo/);
  const edit = source("src/app/(main)/settings/profile/page.tsx");
  assert.doesNotMatch(edit, /Firebase/);
  assert.match(edit, /syncProfileToGame/);
  assert.match(edit, /Save changes/);
});

test("game sync targets the real game profile fields", () => {
  const sync = source("src/services/game-profile-sync.ts");
  assert.match(sync, /\/api\/images\/v4\/uploadsaved/);
  assert.match(sync, /\/account\/me\/profileimage/);
  assert.match(sync, /\/account\/me\/bannerimage/);
  assert.match(sync, /\/account\/me\/bio/);
});

test("synthetic game email is never displayed", () => {
  const verified = source("src/lib/verified.ts");
  assert.match(verified, /@flux\\\.sitey\\\.my/);
  assert.match(source("src/app/(main)/settings/page.tsx"), /displayEmail/);
  assert.match(source("src/app/(main)/settings/accounts/page.tsx"), /displayEmail/);
});

test("search hint does not name a person", () => {
  const shell = source("src/components/layout/recnet-shell.tsx");
  assert.doesNotMatch(shell, /try “|try "/);
  assert.match(shell, /Type at least 2 characters to search Flux\./);
});

test("slow waterfalls are parallelised", () => {
  const game = source("src/services/game-profile.ts");
  assert.match(game, /Promise\.all\(\s*urls\.map/);
  assert.match(game, /GAME_PROFILE_TIMEOUT_MS = 2500/);
  const profile = source("src/app/(main)/[username]/page-client.tsx");
  assert.match(profile, /const \[iFollow, theyFollow, fetched\] = await Promise\.all/);
  const search = source("src/services/flux-search.ts");
  assert.match(search, /peopleScanCache/);
});
