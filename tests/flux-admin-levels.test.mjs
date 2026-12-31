import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const panel = readFileSync(
  new URL("../src/components/admin/fluxrec-admin-panel.tsx", import.meta.url),
  "utf8"
);
const service = readFileSync(
  new URL("../src/services/fluxrec-admin.ts", import.meta.url),
  "utf8"
);

test("admin panel has a Levels control bounded 1-50", () => {
  assert.match(panel, /Levels/);
  assert.match(panel, /Set level/);
  assert.match(panel, /min=\{1\}/);
  assert.match(panel, /max=\{50\}/);
  assert.match(panel, /target < 1 \|\| target > 50/);
});

test("level service calls the admin progression endpoints", () => {
  assert.match(service, /\/api\/admin\/v1\/progression\/set/);
  assert.match(service, /\/api\/admin\/v1\/progression\?username=/);
  assert.match(service, /\/api\/admin\/v1\/progression\/history/);
  assert.match(panel, /getPlayerLevel\(selected\.username\)/);
  assert.match(panel, /setPlayerLevel\(name, target\)/);
});
