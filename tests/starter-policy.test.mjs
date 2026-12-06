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

void test("497d040's starter release-age list is rejected once wrangler 4.156.2 is excluded at the root", () => {
  const leftBehind = starter.replaceAll(" || 1.20261102.1", "").replaceAll(" || 4.156.2", "");
  const gaps = starterPolicyGaps(root, leftBehind);
  assert.ok(
    gaps.some((gap) => gap.includes("wrangler@4.145.0 || 4.156.2")),
    gaps.join("\n"),
  );
});

void test("56db32b's root hono override is rejected when the starter omits it", () => {
  const leftBehind = starter.replace("\n  hono: 4.13.16", "");
  const gaps = starterPolicyGaps(root, leftBehind);
  assert.ok(
    gaps.some((gap) => gap.includes("hono: 4.13.16")),
    gaps.join("\n"),
  );
});
