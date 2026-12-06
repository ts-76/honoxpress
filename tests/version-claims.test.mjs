import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parse } from "yaml";
import { versionClaimErrors } from "../scripts/check-version-claims.mjs";
import { npmVersion } from "../scripts/release/release-gate.mjs";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const watch = "examples/poc/build/honox-watch.ts";
const example = JSON.parse(read("examples/poc/package.json"));
const peer = JSON.parse(read("packages/docs/package.json")).peerDependencies.hono;
const adapter = JSON.parse(read("packages/docs/void/scaffold/package.json")).dependencies[
  "void-plugin-hono-jsx"
];

void test("current requirements agree with their owning manifests", () => {
  assert.deepEqual(versionClaimErrors(), []);
});

void test("historical versions are allowed in migration prose and code strings", () => {
  const files = {
    "migration-note.md":
      "When upgrading from HonoX 0.1.61 and Vite Plus 1.3.0, use the compatibility guide.\n",
    "README.md":
      read("README.md") + "\nWhen upgrading from HonoX 0.1.61, use the compatibility guide.\n",
    [watch]: 'const oldVersionLabel = "HonoX 0.1.61";\n',
  };
  assert.deepEqual(versionClaimErrors({ files }), []);
});

void test("the HonoX comment left behind by 497d040 is rejected", () => {
  const errors = versionClaimErrors({
    files: {
      [watch]: `// Compatibility adapter for pinned HonoX 0.1.61 / Vite Plus ${example.devDependencies["vite-plus"]}.\n`,
    },
  });
  assert.ok(
    errors.some((error) =>
      error.includes(`HonoX pin should be ${example.dependencies.honox}, found 0.1.61`),
    ),
    errors.join("\n"),
  );
});

void test("pinned pre-release versions are checked in full", () => {
  const vite = example.devDependencies["vite-plus"];
  const errors = versionClaimErrors({
    files: {
      [watch]: `// Compatibility adapter for pinned HonoX ${example.dependencies.honox} / Vite Plus ${vite}-beta.1.\n`,
    },
  });
  assert.ok(
    errors.some((error) => error.includes(`Vite Plus pin should be ${vite}, found ${vite}-beta.1`)),
    errors.join("\n"),
  );
});

void test("the frozen pilot uses its own catalog pin", () => {
  const catalog = "pilots/hono-decks/pnpm-workspace.yaml";
  const quoted = JSON.stringify(parse(read(catalog)));
  assert.deepEqual(versionClaimErrors({ files: { [catalog]: quoted } }), []);
});

void test("the previous Hono peer in the requirements is rejected even if the current peer appears elsewhere", () => {
  const source = read("README.md");
  const readme = source.replace(
    `Hono peer dependency is \`${peer}\``,
    "Hono peer dependency is `^4.13.12`",
  );
  assert.notEqual(readme, source);
  const errors = versionClaimErrors({
    files: { "README.md": readme + `\nCurrent range reference: ${peer}\n` },
  });
  assert.ok(
    errors.some((error) =>
      error.includes(`peerDependencies.hono should be ${peer}, found ^4.13.12`),
    ),
    errors.join("\n"),
  );
});

void test("each current Void adapter statement is checked, even when another occurrence is correct", () => {
  const version = adapter.replace(/^\^/, "");
  for (const file of ["README.md", "packages/docs/README.md"]) {
    const source = read(file);
    for (const [current, stale, expected] of [
      [
        `new Void starters use \`${adapter}\``,
        "new Void starters use `^0.8.0`",
        /Void starter adapter range/,
      ],
      [
        `and adapter ${version} on Node`,
        "and adapter 0.8.0 on Node",
        /Void starter adapter version/,
      ],
      [`/blob/v${version}/`, "/blob/v0.8.0/", /Void dependency risks link version/],
    ]) {
      const readme = source.replace(current, stale);
      assert.notEqual(readme, source);
      const errors = versionClaimErrors({ files: { [file]: readme } });
      assert.equal(errors.length, 1, errors.join("\n"));
      assert.match(errors[0], expected);
      assert.match(errors[0], /found \^?0\.8\.0/);
    }
  }
});

void test("a copied npm version literal is rejected", () => {
  for (const declaration of [
    'export const npmVersion = "11.21.0";',
    "export const npmVersion='11.21.0';",
  ]) {
    const errors = versionClaimErrors({
      files: { "scripts/release/release-gate.mjs": declaration },
    });
    assert.match(errors.join("\n"), /copies npm 11\.21\.0.*publisher-policy\.json/);
  }
});

void test("the release gate uses the publisher policy version", () => {
  const policy = JSON.parse(read("scripts/release/publisher-policy.json"));
  assert.equal(npmVersion, policy.version);
});
