import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const citations = [
  { label: "HonoX", dependency: "honox", pattern: /\bHonoX\s+(\d+\.\d+\.\d+)\b/g },
  { label: "Vite Plus", dependency: "vite-plus", pattern: /\bVite Plus\s+(\d+\.\d+\.\d+)\b/g },
];
const sharedExact = ["hono", "honox", "typescript", "vite-plus", "wrangler"];

function sectionLines(text, key) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line === `${key}:` || line.startsWith(`${key}:`));
  if (start < 0) return [];
  const body = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (line && !/^\s/.test(line) && !line.startsWith("#")) break;
    const code = line.replace(/\s+#.*$/, "").trim();
    if (code) body.push(code);
  }
  return body;
}

function walk(directory, files) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (
      entry.name === "node_modules" ||
      entry.name === "dist" ||
      entry.name === "evidence" ||
      entry.name === "tests" ||
      entry.name === ".git" ||
      entry.name === "CHANGELOG.md"
    )
      continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) walk(path, files);
    else if (/\.(?:md|ts|tsx|mjs)$/.test(entry.name)) files.push(path);
  }
  return files;
}

/**
 * Versions written in comments and docs must match the package pin that owns
 * them. Pass `files` to replace repo contents, which is how the 497d040
 * comment and peer-range leftovers are rechecked.
 */
export function versionClaimErrors({ root = repoRoot, files = {} } = {}) {
  const text = (file) => {
    const key = file.split("\\").join("/");
    if (Object.hasOwn(files, key)) return files[key];
    return readFileSync(join(root, file), "utf8");
  };
  const json = (file) => JSON.parse(text(file));
  const errors = [];
  const specOf = (manifest, name) =>
    manifest.dependencies?.[name] ?? manifest.devDependencies?.[name];

  const example = json("examples/poc/package.json");
  const scaffold = json("packages/docs/scaffold/package.json");
  for (const name of sharedExact) {
    const left = specOf(example, name);
    const right = specOf(scaffold, name);
    if (
      /^\d+\.\d+\.\d+$/.test(left ?? "") &&
      /^\d+\.\d+\.\d+$/.test(right ?? "") &&
      left !== right
    ) {
      errors.push(
        `examples/poc/package.json pins ${name} ${left} but packages/docs/scaffold/package.json pins ${right}. The example and the starter must install the same version.`,
      );
    }
  }

  const catalogValue = (start, name) => {
    let directory = start;
    while (directory.startsWith(root)) {
      const file = join(directory, "pnpm-workspace.yaml");
      if (existsSync(file)) {
        const line = sectionLines(readFileSync(file, "utf8"), "catalog").find((entry) =>
          entry.startsWith(`${name}:`),
        );
        if (line)
          return line
            .slice(name.length + 1)
            .trim()
            .replace(/^["']|["']$/g, "");
      }
      if (directory === root) break;
      directory = dirname(directory);
    }
    return undefined;
  };

  const pinFor = (file, dependency) => {
    let directory = dirname(join(root, file));
    while (directory.startsWith(root)) {
      const manifestPath = join(directory, "package.json");
      if (existsSync(manifestPath)) {
        const rel = relative(root, manifestPath);
        const spec = specOf(json(rel), dependency);
        if (spec === "catalog:" || spec?.startsWith("catalog:")) {
          const name = spec === "catalog:" ? dependency : spec.slice("catalog:".length);
          const value = catalogValue(directory, name);
          if (!value)
            return {
              error: `${rel} uses catalog: for ${dependency}, but no catalog entry was found. Add it to the nearest pnpm-workspace.yaml.`,
            };
          return {
            version: value,
            described: `${relative(root, directory)}/pnpm-workspace.yaml catalog ${name}`,
          };
        }
        if (/^\d+\.\d+\.\d+$/.test(spec ?? ""))
          return { version: spec, described: `${rel} ${dependency}` };
      }
      if (directory === root) break;
      directory = dirname(directory);
    }
    const starter = specOf(scaffold, dependency);
    const sampled = specOf(example, dependency);
    if (starter !== sampled) {
      return {
        error: `${file} cites ${dependency}, but the starter pin ${starter} and the example pin ${sampled} disagree. Make packages/docs/scaffold/package.json and examples/poc/package.json match.`,
      };
    }
    if (!/^\d+\.\d+\.\d+$/.test(starter ?? ""))
      return {
        error: `${file} cites ${dependency}, but neither nearby package.json nor the starter has an exact pin.`,
      };
    return {
      version: starter,
      described: `examples/poc/package.json and packages/docs/scaffold/package.json ${dependency}`,
    };
  };

  const seen = new Set(walk(root, []).map((file) => relative(root, file)));
  for (const file of Object.keys(files)) seen.add(file);
  for (const file of seen) {
    if (file.endsWith(".json")) continue;
    const source = text(file);
    for (const citation of citations) {
      for (const match of source.matchAll(citation.pattern)) {
        const pin = pinFor(file, citation.dependency);
        if (pin.error) errors.push(pin.error);
        else if (match[1] !== pin.version) {
          errors.push(
            `${file} cites ${citation.label} ${match[1]}, but ${pin.described} is ${pin.version}. Delete the version from the comment, or quote ${pin.version}. 497d040 bumped the honox pin and left the example watch comment on the previous version.`,
          );
        }
      }
    }
  }

  const docsPackage = json("packages/docs/package.json");
  for (const file of ["README.md", "packages/docs/README.md"]) {
    const source = text(file);
    const peer = docsPackage.peerDependencies.hono;
    const engines = docsPackage.engines.node;
    if (!source.includes(peer)) {
      errors.push(
        `${file} must include the hono peer ${peer} from packages/docs/package.json. 497d040 had to realign the documented peer range with that metadata; quote the peerDependencies.hono value.`,
      );
    }
    if (!source.includes(engines)) {
      errors.push(
        `${file} must include engines.node ${engines} from packages/docs/package.json. Quote that range instead of keeping a separate copy.`,
      );
    }
  }

  const voidPackage = json("packages/docs/void/scaffold/package.json");
  const voidVersion = voidPackage.dependencies.void;
  const adapter = voidPackage.dependencies["void-plugin-hono-jsx"];
  const voidNode = voidPackage.engines.node;
  for (const file of ["README.md", "packages/docs/README.md"]) {
    const source = text(file);
    for (const fact of [`Void ${voidVersion}`, adapter, voidNode]) {
      if (!source.includes(fact)) {
        errors.push(
          `${file} must include ${fact} from packages/docs/void/scaffold/package.json. 0ff2884 and 8febc4a updated the starter and then had to correct the guides that still quoted the previous adapter.`,
        );
      }
    }
  }
  if (!text("CONTRIBUTING.md").includes(voidNode)) {
    errors.push(
      `CONTRIBUTING.md must include the Void node range ${voidNode} from packages/docs/void/scaffold/package.json.`,
    );
  }
  for (const fact of [voidVersion, adapter, voidNode]) {
    if (!text("tests/setup.test.mjs").includes(fact)) {
      errors.push(
        `tests/setup.test.mjs must include ${fact} from packages/docs/void/scaffold/package.json so the installer test cannot drift from the scaffold.`,
      );
    }
  }
  if (!text("scripts/verify-void-standard.mjs").includes(adapter)) {
    errors.push(
      `scripts/verify-void-standard.mjs must include ${adapter} from packages/docs/void/scaffold/package.json.`,
    );
  }

  const published = json("scripts/release/publisher-policy.json").version;
  const packaged = json("package.json").devDependencies.npm;
  const declared = json("release-policy.json").publisherVersion;
  if (packaged !== published || declared !== published) {
    errors.push(
      `npm publisher version is copied in three JSON files. package.json has ${packaged}, release-policy.json publisherVersion is ${declared}, and scripts/release/publisher-policy.json version is ${published}. Make the first two equal the publisher policy. 4d51d67 had to update the copies together.`,
    );
  }
  const copied = text("scripts/release/release-gate.mjs").match(
    /export const npmVersion = "([^"]+)"/,
  );
  if (copied) {
    errors.push(
      `scripts/release/release-gate.mjs copies npm ${copied[1]}. Delete that literal and read scripts/release/publisher-policy.json. 4d51d67 changed the literal in the same commit as package.json because the two had drifted.`,
    );
  }
  return errors;
}
