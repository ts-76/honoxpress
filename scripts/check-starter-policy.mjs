import { readFileSync } from "node:fs";
import { inspect, isDeepStrictEqual } from "node:util";
import { parse } from "yaml";

/** Top-level pnpm settings the starter must ship unchanged, apart from `packages:`. */
const POLICY_KEYS = [
  "allowBuilds",
  "minimumReleaseAgeExclude",
  "catalog",
  "overrides",
  "peerDependencyRules",
];

const ROOT_POLICY = "pnpm-workspace.yaml";
const STARTER_POLICY = "packages/docs/scaffold/pnpm-workspace.yaml";

function parsePolicy(text, file, gaps) {
  try {
    const policy = parse(text);
    if (policy && typeof policy === "object" && !Array.isArray(policy)) return policy;
    gaps.push(`${file} must contain a YAML mapping`);
  } catch (error) {
    gaps.push(`${file} contains invalid YAML: ${error.message}`);
  }
  return null;
}

export function starterPolicyGaps(rootText, starterText) {
  const gaps = [];
  const root = parsePolicy(rootText, ROOT_POLICY, gaps);
  const starter = parsePolicy(starterText, STARTER_POLICY, gaps);
  if (!root || !starter) return gaps;

  if (Object.hasOwn(starter, "packages")) {
    gaps.push(`${STARTER_POLICY} must not declare a packages workspace`);
  }
  for (const key of POLICY_KEYS) {
    if (!Object.hasOwn(root, key)) {
      gaps.push(`${ROOT_POLICY} is missing ${key}`);
    } else if (!Object.hasOwn(starter, key)) {
      gaps.push(`${STARTER_POLICY} is missing ${key}. Copy it from ${ROOT_POLICY}.`);
    } else if (!isDeepStrictEqual(root[key], starter[key])) {
      gaps.push(
        `${key} in ${STARTER_POLICY} does not match ${ROOT_POLICY}. Expected ${inspect(root[key])}, received ${inspect(starter[key])}.`,
      );
    }
  }
  return gaps;
}

export function readStarterPolicyGaps(root = new URL("..", import.meta.url)) {
  const read = (file) => readFileSync(new URL(file, root), "utf8");
  return starterPolicyGaps(read(ROOT_POLICY), read(STARTER_POLICY));
}
