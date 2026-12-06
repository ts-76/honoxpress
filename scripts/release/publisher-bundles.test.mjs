import test from "node:test";
import assert from "node:assert/strict";
import { verifyPublisherBundles } from "./publisher-bundles.mjs";

await test("bundled sources must match the audited installed packages", () => {
  const files = new Map([
    [
      "node_modules/glob/dist/commonjs/index.min.js.map",
      JSON.stringify({
        sources: ["../../node_modules/minimatch/src/index.ts"],
        sourcesContent: ["fixed source"],
      }),
    ],
    [
      "node_modules/minimatch/dist/commonjs/index.js.map",
      JSON.stringify({ sources: ["../../src/index.ts"], sourcesContent: ["fixed source"] }),
    ],
  ]);
  const inventory = [{ name: "minimatch", version: "11.0.2" }];
  assert.equal(verifyPublisherBundles(files, inventory), 1);
  assert.throws(() => verifyPublisherBundles(files, []), /not audited/);
  files.set(
    "node_modules/minimatch/dist/commonjs/index.js.map",
    JSON.stringify({ sources: ["../../src/index.ts"], sourcesContent: ["different source"] }),
  );
  assert.throws(() => verifyPublisherBundles(files, inventory), /differs/);
  assert.throws(() => verifyPublisherBundles(new Map(), inventory), /not inspected/);
});

await test("tar bundles must all match individual source paths and contents", () => {
  const files = new Map();
  const sourceMap = (source, content) =>
    JSON.stringify({ sources: [source], sourcesContent: [content] });
  for (const format of ["commonjs", "esm"]) {
    const dist = `node_modules/tar/dist/${format}`;
    files.set(`${dist}/pack.js.map`, sourceMap("../../src/pack.ts", "pack source"));
    files.set(`${dist}/index.min.js`, "core bundle");
    files.set(`${dist}/index.min.js.map`, sourceMap("../../src/pack.ts", "pack source"));
    files.set(`${dist}/server/index.min.js`, "server bundle");
    files.set(`${dist}/server/index.min.js.map`, sourceMap("../../../src/pack.ts", "pack source"));
  }
  const inventory = [{ name: "tar", version: "8.1.3" }];
  assert.equal(verifyPublisherBundles(files, inventory), 4);

  const bundleMap = "node_modules/tar/dist/esm/server/index.min.js.map";
  files.set(bundleMap, sourceMap("../../../src/other.ts", "pack source"));
  assert.throws(() => verifyPublisherBundles(files, inventory), /Bundled tar source differs/);
  files.set(bundleMap, sourceMap("../../../src/pack.ts", "different source"));
  assert.throws(() => verifyPublisherBundles(files, inventory), /Bundled tar source differs/);
  files.delete(bundleMap);
  assert.throws(() => verifyPublisherBundles(files, inventory), /Missing tar bundle/);
});
