import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

function testCalls(source) {
  return [...stripComments(source).matchAll(/(?<![\w.])test(?:\.(?:only|skip))?\s*\(/g)].length;
}

/** A for-of over a string array that directly wraps test() contributes one case per item. */
function expandedCases(source) {
  const text = stripComments(source);
  let extra = 0;
  for (const loop of text.matchAll(
    /for\s*\(\s*const\s+\w+\s+of\s+\[([^\]]*)\]\s*as\s+const\s*\)\s*\{\s*test\s*\(/g,
  )) {
    const items = [...loop[1].matchAll(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g)].length;
    if (items > 1) extra += items - 1;
  }
  return testCalls(source) + extra;
}

function read(file) {
  return readFileSync(join(root, file), "utf8");
}

function filesIn(directory, extension) {
  return readdirSync(join(root, directory)).filter((name) => name.endsWith(extension));
}

function projectCount(configSource) {
  const projects = configSource.match(/projects:\s*\[([\s\S]*?)\n\s*\],/);
  if (!projects) return 1;
  const names = [...projects[1].matchAll(/\{\s*name:\s*"/g)].length;
  if (!names)
    throw new Error("Add name: to each Playwright project so the acceptance floor can count it");
  return names;
}

function specCases(directory) {
  return filesIn(directory, ".ts").reduce(
    (sum, name) => sum + expandedCases(readFileSync(join(root, directory, name), "utf8")),
    0,
  );
}

/**
 * Floors for the release gate, the evidence snapshot, and the external consumer.
 * Derived from the test sources so a new test() cannot be accepted by editing one
 * copied number and forgetting the others (ee2c361 / ba96a04).
 */
export function deriveAcceptance() {
  return {
    packageTests: filesIn("tests", ".test.ts").reduce(
      (sum, name) => sum + testCalls(readFileSync(join(root, "tests", name), "utf8")),
      0,
    ),
    buildTests: testCalls(read("examples/poc/tests/build.test.mjs")),
    browserTests:
      specCases("examples/poc/tests/browser") *
      projectCount(read("examples/poc/playwright.config.ts")),
    hmrTests:
      specCases("examples/poc/tests/hmr") *
      projectCount(read("examples/poc/playwright.hmr.config.ts")),
  };
}

export const acceptance = deriveAcceptance();

export function assertUnifiedAcceptance(countsByFile) {
  const entries = Object.entries(countsByFile);
  const [firstFile, first] = entries[0];
  for (const [file, counts] of entries.slice(1)) {
    for (const key of Object.keys(first)) {
      if (counts[key] !== first[key]) {
        throw new Error(
          `${key} is ${first[key]} in ${firstFile} and ${counts[key]} in ${file}. Import acceptance from scripts/acceptance-bar.mjs. ee2c361 set the release gate to 39 package tests while snapshot-evidence.mjs still required 38, until ba96a04.`,
        );
      }
    }
  }
}
