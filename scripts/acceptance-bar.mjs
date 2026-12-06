import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Update these counts when the full suites intentionally gain or lose tests.
export const expectedTests = Object.freeze({
  packageTests: 39,
  buildTests: 5,
  browserTests: 34,
  hmrTests: 2,
});

export const readReport = async (file) => JSON.parse(await readFile(file, "utf8"));

export async function readExampleReports(directory) {
  const [buildTests, browserTests, hmrTests] = await Promise.all(
    ["unit-tests.json", "browser-tests.json", "hmr-tests.json"].map((file) =>
      readReport(join(directory, file)),
    ),
  );
  return { buildTests, browserTests, hmrTests };
}

function checkVitestReport(report, suite) {
  assert.equal(report?.success, true, `${suite}: Vitest did not report success`);
  assert.equal(
    report.numPassedTests,
    expectedTests[suite],
    `${suite}: unexpected passed test count`,
  );
  assert.equal(report.numTotalTests, report.numPassedTests, `${suite}: some tests did not pass`);
  assert.equal(report.numFailedTests, 0, `${suite}: tests failed`);
  return report.numPassedTests;
}

function checkPlaywrightReport(report, suite) {
  const stats = report?.stats;
  assert.equal(stats?.expected, expectedTests[suite], `${suite}: unexpected passed test count`);
  for (const status of ["unexpected", "skipped", "flaky"]) {
    assert.equal(stats[status], 0, `${suite}: ${status} tests`);
  }
  return stats.expected;
}

export function checkPackageReport(report) {
  return checkVitestReport(report, "packageTests");
}

export function checkExampleReports(reports) {
  return {
    buildTests: checkVitestReport(reports.buildTests, "buildTests"),
    browserTests: checkPlaywrightReport(reports.browserTests, "browserTests"),
    hmrTests: checkPlaywrightReport(reports.hmrTests, "hmrTests"),
  };
}
