import assert from "node:assert/strict";
import {
  copyFile,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile,
  access,
} from "node:fs/promises";
import { spawn, execFileSync } from "node:child_process";
import { metadataBlockers, approvedMetadataBlockers } from "./release/release-gate.mjs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { acceptance } from "./acceptance-bar.mjs";
import { verifyStarter } from "./verify-starter.mjs";

const root = process.cwd();
const example = path.join(root, "examples/poc");
const artifacts = path.join(root, "artifacts");
await mkdir(artifacts, { recursive: true });
let step = 0;
const run = async (command, args, cwd = root) => {
  const name = `${++step}-${command}-${args[0]}`.replace(/[^\w-]/g, "_");
  console.log(`Consumer verification: ${command} ${args.join(" ")}`);
  const child = spawn(command, args, { cwd, env: process.env, detached: true });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (data) => {
    stdout += data;
  });
  child.stderr.on("data", (data) => {
    stderr += data;
  });
  let timedOut = false;
  const timer = setTimeout(
    () => {
      timedOut = true;
      if (child.pid !== undefined) process.kill(-child.pid, "SIGTERM");
    },
    10 * 60 * 1000,
  );
  const status = await new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
  }).finally(() => clearTimeout(timer));
  const log = stdout + stderr;
  await writeFile(path.join(artifacts, `${name}.log`), log);
  assert.equal(timedOut, false, `${command} timed out; see artifacts/${name}.log`);
  assert.equal(status, 0, `${command} failed (log: artifacts/${name}.log):\n${log.slice(-7000)}`);
  return stdout;
};
const json = async (file) => JSON.parse(await readFile(file, "utf8"));
await mkdir(path.join(root, "packages/docs/dist"), { recursive: true });
await writeFile(path.join(root, "packages/docs/dist/obsolete.js"), "stale package output");
await run("pnpm", ["build:package"]);
await assert.rejects(access(path.join(root, "packages/docs/dist/obsolete.js")));
const packageRoot = path.join(root, "packages/docs");
const packageArtifacts = path.join(artifacts, "package");
await rm(packageArtifacts, { recursive: true, force: true });
await mkdir(packageArtifacts, { recursive: true });
await run("pnpm", ["pack", "--pack-destination", packageArtifacts], packageRoot);
const packed = (await readdir(packageArtifacts)).filter((file) => file.endsWith(".tgz"));
assert.equal(packed.length, 1, "Keep a single evaluation tarball in artifacts");
const tarball = path.join(packageArtifacts, packed[0]);
const files = (await run("tar", ["-tzf", tarball])).trim().split("\n").sort();
for (const file of files)
  assert.match(
    file,
    /^package\/(?:package\.json|README\.md|LICENSE|dist\/(?:adapters\/)?[a-z-]+\.(?:js|d\.ts)|templates\/(?:docs-ui\.tsx|docs-content\.tsx|file-tree\.tsx|type-table\.tsx|code-group\.tsx|figure\.tsx|theme-switch\.tsx|definition-list\.tsx|api-reference\.tsx|docs-layout\.tsx|tabs\.tsx|site-config\.ts|copy-code\.tsx|demo-frame\.tsx|docs\.css|components\.css|tokens\.css)|bin\/(?:honoxpress|framework-presets)\.mjs|starter\/(?:client\.ts|docs-virtual\.d\.ts|mdx-components\.ts)|(?:scaffold|void)\/[\w./-]+)$/,
  );
for (const file of [
  "dist/index.js",
  "dist/index.d.ts",
  "dist/build.js",
  "dist/build.d.ts",
  "dist/markdown.js",
  "dist/markdown.d.ts",
  "templates/docs.css",
  "templates/tokens.css",
  "templates/copy-code.tsx",
  "README.md",
])
  assert.ok(files.includes(`package/${file}`), `Missing packed export: ${file}`);
const pkg = await json(path.join(packageRoot, "package.json"));
assert.equal(pkg.name, "honoxpress", "The chosen package name must reach the tarball");
assert.equal(packed[0], `honoxpress-${pkg.version}.tgz`);
const policy = await json(path.join(root, "release-policy.json"));
const texts = {
  licenseText: await readFile(path.join(packageRoot, "LICENSE"), "utf8"),
  changelog: await readFile(path.join(root, "CHANGELOG.md"), "utf8"),
};
assert.deepEqual(
  approvedMetadataBlockers(pkg, policy, texts),
  [],
  "Approved candidate metadata is incomplete",
);
assert.ok(files.includes("package/LICENSE"), "Approved MIT license must be packed");
assert.equal(
  texts.licenseText,
  await readFile(path.join(root, "LICENSE"), "utf8"),
  "Root and package license differ",
);
assert.equal(
  await run("tar", ["-xOzf", tarball, "package/LICENSE"]),
  texts.licenseText,
  "Packed license differs from approved source",
);
const packedMetadata = JSON.parse(await run("tar", ["-xOzf", tarball, "package/package.json"]));
assert.deepEqual(packedMetadata, pkg, "Packed metadata differs from approved source");
if (policy.stageEnabled === true) {
  assert.deepEqual(
    metadataBlockers(pkg, policy, texts),
    [],
    "Release staging metadata is incomplete",
  );
} else {
  assert.ok(
    metadataBlockers(pkg, policy, texts).includes("staging-disabled"),
    "A public release candidate must retain the disabled staging gate",
  );
}
const consumer = await mkdtemp(path.join(tmpdir(), "honoxpress-consumer-"));
assert.ok(!(await realpath(consumer)).startsWith(await realpath(root)));
console.log(`External consumer: ${consumer}`);
await copyFile(tarball, path.join(consumer, "docs.tgz"));
await copyFile(path.join(root, ".gitignore"), path.join(consumer, ".gitignore"));
for (const file of [
  "app",
  "build",
  "tests",
  "public",
  "content",
  "vite.config.ts",
  "tsconfig.json",
  "cloudflare.config.ts",
  "wrangler.config.ts",
  "playwright.config.ts",
  "playwright.hmr.config.ts",
])
  await cp(path.join(example, file), path.join(consumer, file), { recursive: true });
await cp(path.join(root, "fixtures/consumer/usage.ts"), path.join(consumer, "usage.ts"));
await cp(path.join(root, "fixtures/consumer/smoke.mjs"), path.join(consumer, "smoke.mjs"));
const manifest = await json(path.join(example, "package.json"));
manifest.name = "honoxpress-external-consumer";
manifest.dependencies["honoxpress"] = "file:./docs.tgz";
manifest.scripts = Object.fromEntries(
  Object.entries(manifest.scripts)
    .filter(([name]) => name !== "build:package" && name !== "evidence")
    .map(([name, value]) => [
      name,
      value.replace("pnpm build:package && ", "").replace("--port 5173", "--port 5177"),
    ]),
);
const dependencyVersions = {};
for (const section of ["dependencies", "devDependencies"])
  for (const [name, value] of Object.entries(manifest[section])) {
    if (name === "honoxpress") continue;
    const version = (await json(path.join(example, "node_modules", name, "package.json"))).version;
    dependencyVersions[name] = version;
    if (value !== "catalog:") manifest[section][name] = version;
  }
await writeFile(path.join(consumer, "package.json"), JSON.stringify(manifest, null, 2) + "\n");
let workspace = await readFile(path.join(root, "pnpm-workspace.yaml"), "utf8");
workspace = workspace.replace(/^packages:\n(?:  - .*\n)+/, "");
assert.doesNotMatch(workspace, /^packages:/m);
await writeFile(path.join(consumer, "pnpm-workspace.yaml"), workspace);
await writeFile(path.join(consumer, ".npmrc"), "registry=https://registry.npmjs.org/\n");
for (const [file, from, to] of [
  ["playwright.config.ts", "5173", "5177"],
  ["playwright.config.ts", "8787", "8789"],
  ["wrangler.config.ts", "8787", "8789"],
  ["playwright.hmr.config.ts", "5195", "5197"],
  ["tests/start-hmr.mjs", "5195", "5197"],
]) {
  const target = path.join(consumer, file);
  await writeFile(target, (await readFile(target, "utf8")).replaceAll(from, to));
}
const tsconfig = await json(path.join(consumer, "tsconfig.json"));
tsconfig.include.push("usage.ts");
await writeFile(path.join(consumer, "tsconfig.json"), JSON.stringify(tsconfig, null, 2) + "\n");
await run("pnpm", ["install"], consumer);
await run("pnpm", ["install", "--frozen-lockfile"], consumer);
await copyFile(
  path.join(consumer, "pnpm-lock.yaml"),
  path.join(artifacts, "consumer-pnpm-lock.yaml"),
);
await copyFile(path.join(consumer, "package.json"), path.join(artifacts, "consumer-package.json"));
await run(process.execPath, ["smoke.mjs"], consumer);
const installedPackage = await realpath(path.join(consumer, "node_modules/honoxpress"));
assert.ok(!installedPackage.startsWith(await realpath(packageRoot)));
const installedFiles = [];
for (const file of files) {
  const relative = file.slice("package/".length);
  const expected = createHash("sha256")
    .update(execFileSync("tar", ["-xOzf", tarball, file]))
    .digest("hex");
  const actual = createHash("sha256")
    .update(await readFile(path.join(installedPackage, relative)))
    .digest("hex");
  assert.equal(actual, expected, `Installed ${relative} differs from the evaluated tarball`);
  installedFiles.push({ file: relative, sha256: actual });
}
await writeFile(
  path.join(artifacts, "installed-package-files.json"),
  JSON.stringify(installedFiles, null, 2) + "\n",
);
await run("pnpm", ["fmt"], consumer);
try {
  await run("pnpm", ["verify"], consumer);
} catch (error) {
  // Keep browser traces and the fixture identity when an external check fails.
  for (const directory of ["test-results", "dist/evidence"])
    await cp(path.join(consumer, directory), path.join(artifacts, "consumer-failure", directory), {
      recursive: true,
    }).catch(() => {});
  throw error;
}
const unit = await json(path.join(consumer, "dist/evidence/unit-tests.json"));
const browser = await json(path.join(consumer, "dist/evidence/browser-tests.json"));
const hmr = await json(path.join(consumer, "dist/evidence/hmr-tests.json"));
const cf = await json(path.join(consumer, "dist/evidence/cf-build.json"));
assert.equal(unit.numPassedTests, acceptance.buildTests);
assert.equal(unit.numFailedTests, 0);
assert.equal(unit.success, true);
assert.equal(browser.stats.expected, acceptance.browserTests);
assert.equal(browser.stats.unexpected, 0);
assert.equal(hmr.stats.expected, acceptance.hmrTests);
assert.equal(hmr.stats.unexpected, 0);
assert.equal(cf.passed, true);
const graphs = {};
for (const target of ["worker", "client"]) {
  const graph = await json(path.join(consumer, `dist/evidence/${target}-modules.json`));
  const leaked = graph.loaded.filter((id) =>
    /\.mdx?|@mdx-js|remark-|unified|micromark|\/build\/markdown-fixture|markdown-content|\/(?:docs|honoxpress)\/dist\/build\.js/.test(
      id,
    ),
  );
  assert.deepEqual(leaked, [], `Consumer ${target} leaks docs/compiler/build entry`);
  graphs[target] = { loadedModules: graph.loaded.length, docsCompilerOrBuildModules: leaked };
}
await rm(consumer, { recursive: true, force: true });
await assert.rejects(access(consumer));
const starter = await verifyStarter({ tarball, run, artifacts });
const evidence = {
  capturedAt: new Date().toISOString(),
  commit: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
  node: process.version,
  package: {
    name: pkg.name,
    version: pkg.version,
    private: pkg.private,
    license: pkg.license ?? "undecided",
    exports: pkg.exports,
  },
  tarball: {
    filename: packed[0],
    sha256: createHash("sha256")
      .update(await readFile(tarball))
      .digest("hex"),
    files,
  },
  externalConsumer: {
    outsideRepository: true,
    packageInstalledFromTarball: true,
    installedPackageBytesMatchTarball: true,
    packageStaleOutputRemoved: true,
    workspaceOrSourceLinks: false,
    successfulDirectoryRemoved: true,
  },
  validation: {
    runtimeAndPrivateExports: "passed",
    types: "passed (including expected type errors)",
    templatesAndCss: "passed",
    staticChecks: "passed; deny-warnings",
    clientSSGWorker: "passed",
    buildTests: unit.numPassedTests,
    browserTests: browser.stats.expected,
    hmrTests: hmr.stats.expected,
    cfBuild: "passed",
    cfDryRun: "passed; no deployment",
  },
  graphs,
  starter,
  dependencyVersions,
  consumerLockfileSha256: createHash("sha256")
    .update(await readFile(path.join(artifacts, "consumer-pnpm-lock.yaml")))
    .digest("hex"),
  npmPublish: "not executed",
  cloudflareDeployment: "not executed",
};
await mkdir(path.join(packageRoot, "evidence"), { recursive: true });
await writeFile(
  path.join(packageRoot, "evidence/consumer.json"),
  JSON.stringify(evidence, null, 2) + "\n",
);
console.log("Packed external consumer verification passed; temporary directory removed");
