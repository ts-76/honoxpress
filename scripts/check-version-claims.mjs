import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const exampleManifest = "examples/poc/package.json";
const honoxScaffold = "packages/docs/scaffold/package.json";
const docsManifest = "packages/docs/package.json";
const voidScaffold = "packages/docs/void/scaffold/package.json";
const pilotManifest = "pilots/hono-decks/package.json";
const pilotWorkspace = "pilots/hono-decks/pnpm-workspace.yaml";
const publisherPolicy = "scripts/release/publisher-policy.json";

// Match current requirement statements and pinned watch comments. Migration
// examples and historical prose outside these statements can cite earlier versions.
export function versionClaimErrors({ root = repoRoot, files = {} } = {}) {
  const text = (file) =>
    Object.hasOwn(files, file) ? files[file] : readFileSync(join(root, file), "utf8");
  const json = (file) => JSON.parse(text(file));
  const errors = [];

  function checkClaims(file, pattern, expected, labels, { optional = false } = {}) {
    const claims = [...text(file).matchAll(pattern)];
    if (!claims.length && !optional) errors.push(`${file}: missing ${labels.join(", ")}`);
    for (const claim of claims) {
      for (const [index, value] of expected.entries()) {
        const actual = claim[index + 1]?.trim();
        if (!value || actual !== value) {
          errors.push(`${file}: ${labels[index]} should be ${value}, found ${actual}`);
        }
      }
    }
  }

  const specOf = (manifest, name) =>
    manifest.dependencies?.[name] ?? manifest.devDependencies?.[name];
  const example = json(exampleManifest);
  const scaffold = json(honoxScaffold);
  for (const name of ["hono", "honox", "typescript", "vite-plus", "wrangler"]) {
    const examplePin = specOf(example, name);
    const scaffoldPin = specOf(scaffold, name);
    if (examplePin !== scaffoldPin) {
      errors.push(
        `${exampleManifest}: ${name} ${examplePin} differs from ${scaffoldPin} in ${honoxScaffold}`,
      );
    }
  }

  const examplePins = [specOf(example, "honox"), specOf(example, "vite-plus")];
  const tools = ["HonoX pin", "Vite Plus pin"];
  const pinnedWatch =
    /^\s*\/\/ Compatibility adapter for pinned HonoX (\S+) \/ Vite Plus (\S+?)\.\s*$/gm;
  checkClaims("examples/poc/build/honox-watch.ts", pinnedWatch, examplePins, tools, {
    optional: true,
  });
  checkClaims(
    "packages/docs/README.md",
    /^For the tested HonoX (\S+) \/ Vite Plus (\S+) setup,/gm,
    examplePins,
    tools,
  );

  const pilot = json(pilotManifest);
  const pilotViteSpec = specOf(pilot, "vite-plus");
  const pilotCatalog = parse(text(pilotWorkspace));
  const pilotVite =
    pilotViteSpec === "catalog:" ? pilotCatalog.catalog?.["vite-plus"] : pilotViteSpec;
  const pilotPins = [specOf(pilot, "honox"), pilotVite];
  checkClaims("pilots/hono-decks/build/honox-watch.ts", pinnedWatch, pilotPins, tools, {
    optional: true,
  });
  checkClaims(
    "pilots/hono-decks/README.md",
    /^The consumer's `build\/honox-watch\.ts` adapter registers an absolute `app` directory for HonoX (\S+) \/ Vite Plus (\S+),/gm,
    pilotPins,
    tools,
  );

  const docs = json(docsManifest);
  const voidPackage = json(voidScaffold);
  const adapterRange = voidPackage.dependencies["void-plugin-hono-jsx"];
  const adapterVersion = adapterRange.replace(/^\^/, "");
  for (const file of ["README.md", "packages/docs/README.md"]) {
    checkClaims(
      file,
      /^The package is ESM\. Node\.js engines are `([^`]+)`; the Hono peer dependency is `([^`]+)`\./gm,
      [docs.engines.node, docs.peerDependencies.hono],
      ["engines.node", "peerDependencies.hono"],
    );
    checkClaims(
      file,
      /^It supports `void-plugin-hono-jsx [^`]+`; new Void starters use `([^`]+)`\./gm,
      [adapterRange],
      ["Void starter adapter range"],
    );
    checkClaims(
      file,
      /^New Void starters use Void (\S+) and adapter (\S+) on Node (.+?)\. /gm,
      [voidPackage.dependencies.void, adapterVersion, voidPackage.engines.node],
      ["Void starter version", "Void starter adapter version", "Void starter Node range"],
    );
    checkClaims(
      file,
      /^New Void starters use [^\n]+?\bAdapter (\S+) retains the documented \[Void\/Cloudflare dependency risks\]\(https:\/\/github\.com\/ts-76\/void-plugin-hono-jsx\/blob\/v([^/]+)\/docs\/dependency-security\.md\)/gm,
      [adapterVersion, adapterVersion],
      ["Void dependency risks adapter version", "Void dependency risks link version"],
    );
  }
  checkClaims(
    "CONTRIBUTING.md",
    /^The Void consumer uses its own dependency graph with Node (.+?)\. See/gm,
    [voidPackage.engines.node],
    ["Void starter Node range"],
  );

  const published = json(publisherPolicy).version;
  const packaged = json("package.json").devDependencies.npm;
  const declared = json("release-policy.json").publisherVersion;
  if (packaged !== published || declared !== published) {
    errors.push(
      `npm publisher version must match ${publisherPolicy} (${published}). package.json has ${packaged}, and release-policy.json has ${declared}.`,
    );
  }
  const copied = text("scripts/release/release-gate.mjs").match(
    /^[ \t]*(?:export\s+)?const\s+npmVersion\s*=\s*(["'`])([^"'`]+)\1/m,
  );
  if (copied) {
    errors.push(
      `scripts/release/release-gate.mjs copies npm ${copied[2]}. Read ${publisherPolicy}.`,
    );
  }
  return errors;
}
