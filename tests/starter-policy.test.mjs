import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { readStarterPolicyGaps, starterPolicyGaps } from "../scripts/check-starter-policy.mjs";

const root = readFileSync(new URL("../pnpm-workspace.yaml", import.meta.url), "utf8");
const starter = readFileSync(
  new URL("../packages/docs/scaffold/pnpm-workspace.yaml", import.meta.url),
  "utf8",
);

void test("the shipped starter pnpm policy matches the root policy", () => {
  assert.deepEqual(readStarterPolicyGaps(), []);
});

void test("equivalent YAML quoting, mapping order, and flow syntax are accepted", () => {
  const equivalent = starter
    .replace(
      "allowBuilds:\n  esbuild: true\n  workerd: true",
      "'allowBuilds': {workerd: true, esbuild: true}",
    )
    .replace("  hono: 4.13.16", '  "hono": "4.13.16"');
  assert.notEqual(equivalent, starter);
  assert.deepEqual(starterPolicyGaps(root, equivalent), []);
});

void test("changing the nesting of an otherwise identical rule is rejected", () => {
  const misplaced = starter.replace('    vite: "*"', '  vite: "*"');
  assert.notEqual(misplaced, starter);
  assert.match(
    starterPolicyGaps(root, misplaced).join("\n"),
    /peerDependencyRules.*does not match/,
  );
});

void test("a starter workspace declaration is rejected even when quoted or empty", () => {
  for (const declaration of ['"packages": ["apps/*"]', "'packages': []", "packages:"]) {
    assert.match(
      starterPolicyGaps(root, `${starter}\n${declaration}\n`).join("\n"),
      /packages workspace/,
    );
  }
});

void test("invalid YAML is rejected", () => {
  assert.match(starterPolicyGaps(root, `${starter}\noverrides: {}\n`).join("\n"), /invalid YAML/);
});

void test("497d040's starter exception omits the root's Wrangler 4.156.2 pin", () => {
  const leftBehind = starter.replace("wrangler@4.145.0 || 4.156.2", "wrangler@4.145.0");
  assert.notEqual(leftBehind, starter);
  assert.match(
    starterPolicyGaps(root, leftBehind).join("\n"),
    /minimumReleaseAgeExclude[\s\S]+wrangler@4\.145\.0 \|\| 4\.156\.2/,
  );
});

void test("56db32b's root Hono override is required in the starter too", () => {
  const leftBehind = starter.replace("\n  hono: 4.13.16", "");
  assert.notEqual(leftBehind, starter);
  assert.match(starterPolicyGaps(root, leftBehind).join("\n"), /overrides[\s\S]+hono: '4\.13\.16'/);
});
