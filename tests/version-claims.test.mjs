import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { versionClaimErrors } from "../scripts/check-version-claims.mjs";

void test("comments and guides quote the package pins", () => {
  assert.deepEqual(versionClaimErrors(), []);
});

void test("the HonoX comment left behind by 497d040 is rejected", () => {
  const errors = versionClaimErrors({
    files: {
      "examples/poc/build/honox-watch.ts":
        "// Compatibility adapter for pinned HonoX 0.1.61 / Vite Plus 1.4.0.\n",
    },
  });
  assert.ok(
    errors.some((error) => error.includes("HonoX 0.1.61") && error.includes("0.1.62")),
    errors.join("\n"),
  );
});

void test("a guide that still quotes the previous hono peer is rejected", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8").replaceAll(
    "^4.13.16",
    "^4.13.12",
  );
  const errors = versionClaimErrors({ files: { "README.md": readme } });
  assert.ok(
    errors.some((error) => error.includes("^4.13.16") && error.includes("peerDependencies.hono")),
    errors.join("\n"),
  );
});

void test("a copied npm version literal is rejected", () => {
  const errors = versionClaimErrors({
    files: {
      "scripts/release/release-gate.mjs": 'export const npmVersion = "11.21.0";\n',
    },
  });
  assert.ok(
    errors.some((error) => error.includes("11.21.0") && error.includes("publisher-policy.json")),
    errors.join("\n"),
  );
});
