# Private npm publisher dependency exception

The private runtime pins `postcss-selector-parser` 7.2.1 and omits the unused `npm init` dependencies `init-package-json` and `promzard`. The upstream npm manifest retains its declared ranges. The installer extracts only the locked packages from verified archives, so this runtime does not support project initialization. Do not run a dependency install inside it.

The publisher reconstructs the official npm 11.21.1 CLI from integrity-pinned archives. Its private lock selects `glob` 14.0.7, `minimatch` 11.0.10 and `tar` 8.1.3 outside the ranges specified by npm and several of its dependencies. These pins apply to the restricted release commands. The lock also pins `path-scurry` 3.0.0 and `@isaacs/nonrecursive-glob-match` 1.1.0.

`glob` 14.0.7 addresses GHSA-c6wh-w8c3-cv3g and GHSA-qxr8-q827-836c. Its default bundles still embed `minimatch` 11.0.5. After verifying the archives, the installer selects glob's upstream raw CommonJS and ESM entrypoints and removes the bundled executables and maps. The raw entrypoints resolve the pinned `minimatch` 11.0.10 covered by the OSV inventory.

The bundle check compares embedded dependencies with the installed packages in that inventory. It also requires all four tar 8 bundles and matches their embedded sources by path and content against individual module maps from the pinned tar archive. Integrity hashes cover the reconstructed runtime files. A fresh OSV audit must have zero unreviewed findings.

The installer checks and adapts the locked npm and pacote call sites for the tar 8 creation, listing and extraction APIs. The runtime test covers package contents, executable modes, extraction and dry-run publication.

The publisher CI also checks the actual pinned CLI's pack/ignore behavior, version operation, and `publish` and `stage publish` dry-runs against a local registry that rejects writes. These checks do not establish compatibility for other npm commands or prove real OIDC exchange, provenance signing, or registry acceptance. The existing release-time OIDC, exact-artifact, provenance and owner approval gates remain required. Replace this exception with an upstream-supported dependency set when available; update the lock, inventory, file hashes, bundle verification and tests together.
