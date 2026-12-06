import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { acceptance, assertUnifiedAcceptance, deriveAcceptance } from "../acceptance-bar.mjs";

const gates = [
  "scripts/release/release-gate.mjs",
  "scripts/release/release.test.mjs",
  "scripts/verify-consumer.mjs",
  "examples/poc/build/snapshot-evidence.mjs",
];

void test("package, build, browser, and HMR floors come from the test sources", () => {
  assert.deepEqual(acceptance, deriveAcceptance());
  assert.deepEqual(
    acceptance,
    { packageTests: 39, buildTests: 5, browserTests: 34, hmrTests: 2 },
    "The acceptance floor changed with the test sources. Update this expectation if the new tests should count. Do not copy the numbers back into release-gate, snapshot-evidence, or verify-consumer; they import scripts/acceptance-bar.mjs.",
  );
});

void test("release gates import the floor instead of restating it", () => {
  const restated =
    /(?:numPassedTests(?:\s*!==|,)|browserTests,\s*|buildTests,\s*|stats\.expected,\s*|stats\.expected\s*!==\s*)\d+/;
  for (const file of gates) {
    const source = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
    assert.match(source, /acceptance-bar/);
    assert.doesNotMatch(source, restated, `${file} copies an acceptance count`);
  }
});

void test("the package-test split left by ee2c361 is rejected", () => {
  assert.throws(
    () =>
      assertUnifiedAcceptance({
        "scripts/release/release-gate.mjs": {
          packageTests: 39,
          buildTests: 5,
          browserTests: 34,
          hmrTests: 2,
        },
        "examples/poc/build/snapshot-evidence.mjs": {
          packageTests: 38,
          buildTests: 5,
          browserTests: 34,
          hmrTests: 2,
        },
      }),
    /packageTests is 39 in scripts\/release\/release-gate\.mjs and 38 in examples\/poc\/build\/snapshot-evidence\.mjs/,
  );
});
