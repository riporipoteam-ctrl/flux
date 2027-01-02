import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const layout = readFileSync("src/app/(main)/layout.tsx", "utf8");
const publicBlock = layout.slice(layout.indexOf("PUBLIC_INFO_PATHS"), layout.indexOf("]);", layout.indexOf("PUBLIC_INFO_PATHS")));

test("info pages are public, private/admin routes stay gated", () => {
  for (const path of [
    "/creators", "/creator", "/reporting", "/report", "/code-of-conduct",
    "/conduct", "/support", "/help", "/appeal", "/games/licenses",
    // rec.net rebuild: signed-out browsing of home/profile/rooms/shop.
    "/home", "/profile", "/rooms", "/shop", "/news", "/events",
  ]) {
    assert.ok(publicBlock.includes(`"${path}"`), `${path} must be a public info path`);
  }
  for (const path of ["/admin", "/messages", "/settings", "/mod"]) {
    assert.ok(!publicBlock.includes(`"${path}"`), `${path} must stay login-gated`);
  }
  assert.ok(layout.includes("isPublicInfo"), "layout must exempt public info from the login redirect");
});

test("creator and reporting pages exist and explain the support share", () => {
  const creators = readFileSync("src/app/(main)/creators/page.tsx", "utf8");
  assert.match(creators, /support share/i);
  assert.match(creators, /costs you nothing extra/i);
  assert.match(creators, /More Info/);
  const reporting = readFileSync("src/app/(main)/reporting/page.tsx", "utf8");
  assert.match(reporting, /Report a player in game/);
  assert.ok(existsSync("src/app/(main)/code-of-conduct/page.tsx"));
  assert.ok(existsSync("src/app/(main)/creator/page.tsx"));
  assert.ok(existsSync("src/app/(main)/report/page.tsx"));
});
