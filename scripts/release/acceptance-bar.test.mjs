import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  checkExampleReports,
  checkPackageReport,
  expectedTests,
  readReport,
} from "../acceptance-bar.mjs";

function vitestReport(passed) {
  return {
    success: true,
    numPassedTests: passed,
    numTotalTests: passed,
    numFailedTests: 0,
  };
}

function playwrightReport(passed) {
  return { stats: { expected: passed, skipped: 0, unexpected: 0, flaky: 0 }, suites: [] };
}

function exampleReports() {
  return {
    buildTests: vitestReport(expectedTests.buildTests),
    browserTests: playwrightReport(expectedTests.browserTests),
    hmrTests: playwrightReport(expectedTests.hmrTests),
  };
}

void test("checks the counts in the test runner reports", () => {
  assert.equal(
    checkPackageReport(vitestReport(expectedTests.packageTests)),
    expectedTests.packageTests,
  );
  assert.deepEqual(checkExampleReports(exampleReports()), {
    buildTests: expectedTests.buildTests,
    browserTests: expectedTests.browserTests,
    hmrTests: expectedTests.hmrTests,
  });
  assert.throws(
    () => checkPackageReport(vitestReport(expectedTests.packageTests + 1)),
    /packageTests: unexpected passed test count/,
  );
  for (const suite of ["buildTests", "browserTests", "hmrTests"]) {
    const reports = exampleReports();
    reports[suite] =
      suite === "buildTests"
        ? vitestReport(expectedTests[suite] - 1)
        : playwrightReport(expectedTests[suite] - 1);
    assert.throws(
      () => checkExampleReports(reports),
      new RegExp(`${suite}: unexpected passed test count`),
    );
  }
});

void test("reports with skipped or flaky tests fail even if the passed count matches", () => {
  const report = vitestReport(expectedTests.packageTests);
  report.numTotalTests += 1;
  assert.throws(() => checkPackageReport(report), /some tests did not pass/);
  for (const status of ["skipped", "flaky", "unexpected"]) {
    const reports = exampleReports();
    reports.browserTests.stats[status] = 1;
    assert.throws(() => checkExampleReports(reports), new RegExp(`browserTests: ${status} tests`));
  }
});

void test("test:unit includes new unit files in the runner report", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "honoxpress-unit-discovery-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const file of ["package.json", "vite.config.ts"])
    await copyFile(new URL(`../../${file}`, import.meta.url), path.join(root, file));
  await symlink(
    fileURLToPath(new URL("../../node_modules", import.meta.url)),
    path.join(root, "node_modules"),
  );
  await mkdir(path.join(root, "tests"));
  for (const name of ["core", "added-unit"]) {
    await writeFile(
      path.join(root, `tests/${name}.test.ts`),
      `import { test } from "vite-plus/test"; test("${name}", () => {});\n`,
    );
  }
  const manifest = await readReport(path.join(root, "package.json"));
  const result = spawnSync("sh", ["-c", manifest.scripts["test:unit"]], {
    cwd: root,
    env: {
      ...process.env,
      PATH: `${path.join(root, "node_modules/.bin")}${path.delimiter}${process.env.PATH}`,
    },
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const { numPassedTests } = await readReport(path.join(root, "artifacts/package-tests.json"));
  assert.equal(numPassedTests, 2);
});

void test("the evidence command accepts the current runner reports and rejects a report one package test short (ee2c361)", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "honoxpress-snapshot-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const example = path.join(root, "examples/poc");
  for (const directory of [
    "artifacts",
    "bin",
    "examples/poc/dist/evidence",
    "examples/poc/dist/public/docs",
    "examples/poc/dist/public/ja/docs",
    "examples/poc/dist/worker",
    "examples/poc/test-results/fixture-production-local",
  ])
    await mkdir(path.join(root, directory), { recursive: true });
  await symlink(
    fileURLToPath(new URL("../../examples/poc/node_modules", import.meta.url)),
    path.join(example, "node_modules"),
  );
  await writeFile(path.join(root, "bin/cf"), "#!/bin/sh\nprintf 'cf v1.0.0\\n'\n", { mode: 0o755 });
  const save = (file, value) => writeFile(path.join(example, file), JSON.stringify(value));
  const reports = exampleReports();
  await save("dist/evidence/unit-tests.json", reports.buildTests);
  await save("dist/evidence/browser-tests.json", reports.browserTests);
  await save("dist/evidence/hmr-tests.json", reports.hmrTests);
  await save("dist/evidence/cf-build.json", { passed: true });
  for (const name of ["worker-modules", "client-modules"])
    await save(`dist/evidence/${name}.json`, { loaded: [] });
  for (const name of ["client-manifest", "ssg", "eager-control"])
    await save(`dist/evidence/${name}.json`, {});
  for (const file of [
    "dist/public/docs/getting-started.html",
    "dist/public/ja/docs/getting-started.html",
    "dist/worker/index.js",
    ...["english", "japanese", "mobile", "dark"].map(
      (name) => `test-results/fixture-production-local/${name}.png`,
    ),
  ])
    await writeFile(path.join(example, file), "fixture");
  const snapshot = () =>
    spawnSync(
      process.execPath,
      [fileURLToPath(new URL("../../examples/poc/build/snapshot-evidence.mjs", import.meta.url))],
      {
        cwd: example,
        env: {
          ...process.env,
          PATH: `${path.join(root, "bin")}${path.delimiter}${process.env.PATH}`,
        },
        encoding: "utf8",
      },
    );
  await save("../../artifacts/package-tests.json", vitestReport(expectedTests.packageTests));
  const matching = snapshot();
  assert.equal(matching.status, 0, matching.stderr);
  await save("../../artifacts/package-tests.json", vitestReport(expectedTests.packageTests - 1));
  const historical = snapshot();
  assert.equal(historical.status, 1, historical.stderr);
  assert.match(historical.stderr, /packageTests: unexpected passed test count/);
});
