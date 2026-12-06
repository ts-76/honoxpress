import { readFileSync } from "node:fs";

/** Top-level pnpm settings the starter must ship unchanged, apart from `packages:`. */
const POLICY_KEYS = [
  "allowBuilds",
  "minimumReleaseAgeExclude",
  "catalog",
  "overrides",
  "peerDependencyRules",
];

/**
 * Non-comment lines of one top-level mapping. The starter file is a hand copy
 * of the root policy; comments may differ, the settings may not.
 */
export function policyBody(text, key) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line === `${key}:` || line.startsWith(`${key}:`));
  if (start < 0) return null;
  const body = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (line && !/^\s/.test(line) && !line.startsWith("#")) break;
    const code = line.replace(/\s+#.*$/, "").trim();
    if (code) body.push(code);
  }
  return body;
}

export function starterPolicyGaps(rootText, starterText) {
  const gaps = [];
  if (/^packages:/m.test(starterText)) {
    gaps.push(
      "packages/docs/scaffold/pnpm-workspace.yaml must not declare a packages workspace. The starter is one project; delete the packages: block.",
    );
  }
  for (const key of POLICY_KEYS) {
    const root = policyBody(rootText, key);
    const starter = policyBody(starterText, key);
    if (!root) {
      gaps.push(`pnpm-workspace.yaml is missing ${key}`);
      continue;
    }
    if (!starter) {
      gaps.push(
        `packages/docs/scaffold/pnpm-workspace.yaml is missing ${key}. Copy that block from pnpm-workspace.yaml. The starter policy is a hand copy and was left behind when the root policy changed.`,
      );
      continue;
    }
    const missing = root.filter((line) => !starter.includes(line));
    const extra = starter.filter((line) => !root.includes(line));
    if (missing.length || extra.length) {
      gaps.push(
        `${key} in packages/docs/scaffold/pnpm-workspace.yaml does not match pnpm-workspace.yaml. Copy the root ${key} block into the starter. Missing: ${missing.join(" | ") || "(none)"}. Extra: ${extra.join(" | ") || "(none)"}.`,
      );
    }
  }
  return gaps;
}

export function readStarterPolicyGaps(root = new URL("..", import.meta.url)) {
  const read = (file) => readFileSync(new URL(file, root), "utf8");
  return starterPolicyGaps(
    read("pnpm-workspace.yaml"),
    read("packages/docs/scaffold/pnpm-workspace.yaml"),
  );
}
