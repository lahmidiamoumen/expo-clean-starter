# v1.1.0 verification

The starter pins Node 26, pnpm 10.34.9, Expo 58.1.0, React Native 0.88.1,
Drizzle ORM 0.45.4 and Drizzle Kit 0.31.11.

## Production readiness review — 2026-11-28

Release sign-off remains pending the local Supabase and physical-device gates below.
The source review and fixes used Node 26.13.1 and pnpm 10.34.9 on Windows.

### Architecture reviewed

| Owner | Responsibility |
| --- | --- |
| `app/`, `src/presentation/` | Thin routes, account/workspace selection and protected UI lifecycle |
| `src/composition-root/` | Concrete adapters, feature registration and workspace resource ownership |
| `src/modules/*/domain`, `application` | Pure policies, typed results and inward-facing contracts |
| `src/modules/stock/data/` | Local transactions, reconciliation, remote validation and synchronization |
| `src/modules/stock/presentation/` | Stock view data and actions through the repository/use case |
| `src/shared/` | Feature-neutral encryption, session storage, outbox infrastructure and scheduling |
| `supabase/` | Membership authorization, canonical operation receipts and ordered change publication |

The reference flow is route → shell → registered feature screen → ViewModel → use case →
repository port. The composition root supplies the local SQLite repository and remote sync adapter.
Feature boundaries, pure application contracts and atomic local writes are substantive strengths;
the review did not find a reason to reorganize the project. The checks enforce these boundaries.

### Findings addressed

| Finding | Change and regression evidence |
| --- | --- |
| Background events reset the five-minute idle timer; clock rollback also skipped reauthentication. | Preserve the first inactive timestamp and require authentication after rollback. Two component regressions cover both paths. |
| SecureStore chunk boundaries could split supplementary Unicode characters. | Chunk whole code points within the native byte budget. A UTF-8 storage roundtrip test reproduced the original corruption and passes after the fix. |
| Replacing a session could delete chunks still needed by a concurrent read. | Serialize reads with writes/removals per storage key. A delayed-read regression reproduced the original incomplete value. |
| Revocation cleanup treated undecodable evidence as already backed up. | Require an upload receipt for every retained evidence row, keeping unreadable evidence encrypted until the original retention deadline. A real SQLite regression covers retention and expiry. |
| A pulled stock movement could delete another feature's outbox entry sharing its operation ID. | Scope acknowledgement deletion to the stock operation kind. A real SQLite regression retains the unrelated entry. |
| SQL's nullable timestamp comparison allowed a malformed movement into the shared feed. | Add `20261128000100_validate_stock_movement.sql`, preserving both public RPC signatures and rejecting incomplete input before sequence allocation. Ten new pgTAP assertions are prepared; execution awaits Docker. |
| The direct Zod 3 dependency matched a high-severity resource-consumption advisory. | Upgrade to Zod 4.6.6. Preserve the previous PostgreSQL UUID acceptance with `z.guid()` and an adapter regression. |
| The negative-test harness could not import ESLint configuration on Windows. | Use `pathToFileURL` for the existing config import. The original import failure was reproduced independently; assertions and thresholds are unchanged. |

The dependency finding is tracked in [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5).
The pinned Drizzle Kit publishes declarations expecting Zod 3 types. A version-specific pnpm patch
changes only its two API declaration files to import `zod/v3`, the compatibility types included in
Zod 4. Drizzle Kit's runtime and migration format are unchanged. The entity validator uses the
supported Zod 4 APIs while retaining every existing strict validation rule.

Existing migrations, rule files, agent configurations and established tests were preserved.
Comparison with the original v1.1.0 archive confirmed that applied migrations and the original
verification scripts were unchanged before the approved Windows import fix in `scripts/fixtures.mjs`.
The approved dependency compatibility changes also update the package manifest, lockfile, pnpm patch
registration and entity validator. No gate, assertion or threshold was weakened.

### Evidence from this review

- All 89 application tests passed: 39 unit/component, 29 real SQLite offline and 21 adapter tests.
  Domain/application coverage, offline coverage and per-module coverage gates passed.
- Complete `pnpm verify:fast` result: pending the final generator/negative-fixture checks.
- `pnpm install --frozen-lockfile --offline` passed with the registered declaration patch.
- Expo's offline dependency compatibility comparison passed. Its own warning says offline
  validation is less reliable than an online comparison.
- Android and iOS production Metro exports passed with a synthetic public backend configuration.
  Final exports after the dependency update are pending. These exports do not verify a real backend.
- Android prebuild and `scripts/check-native-config.mjs` passed in a disposable copy under `.expo/`.
  Generated Gradle configuration enables SQLCipher and includes device authentication.
- `pnpm audit --prod --json` reports zero high/critical and four moderate findings. The remaining
  paths are Expo fingerprint/Jest tooling: [glob cancellation](https://github.com/isaacs/node-glob/security/advisories/GHSA-3g3m-2fjr-6pw4)
  and [minimatch amplification](https://github.com/isaacs/minimatch/security/advisories/GHSA-g3hv-75wg-m249).
  No blanket dependency override was used to force incompatible major versions into those tools.
- One component test timed out during an earlier verification attempt while native generation and
  bundling were running. The isolated run subsequently passed all 39 unit/component tests with
  the original timeout and test rules.

### Outstanding release gates

- `supabase start` failed, including outside the sandbox: the Docker engine pipe
  `//./pipe/docker_engine` does not exist. The fresh-stack `pnpm verify` gate cannot be signed off.
  Database type regeneration/diff, pgTAP (including the new migration tests), authenticated HTTP
  contracts and commit-order verification still need a Docker-enabled host.
- Mobile Dev discovery reported missing Android SDK Platform-Tools (`adb`), so no Android native
  build or device runtime tests were performed. iOS native compilation/device testing was not
  performed on this Windows host.
- Rebuild native development clients and verify SQLCipher's version and wrong-key rejection,
  SecureStore/biometric behavior, idle-lock transitions, offline restarts and revocation recovery
  on physical Android and iOS devices before release.
- The forward migration prevents new invalid movements. A deployed database already containing
  invalid historical payloads needs an explicit remediation review; timestamps cannot be inferred
  safely or rewritten silently.
- Adopters still own app identity, real backend configuration, telemetry integration, signing,
  operational recovery and store acceptance as described in `docs/releasing.md`.

## Original packaged-build evidence

- `node scripts/verify.mjs --fast` completed successfully. The available host used Node 24.22.3;
  the required Node 26 run remains enforced by `engines`, `.node-version` and CI.
- Strict TypeScript, typed ESLint, React Hooks, suppression scanning, Knip and the complete
  dependency graph passed.
- All 31 architecture, lint, TypeScript and suppression negative fixtures were rejected.
- 35 unit/component tests, 27 real SQLite offline repository/sync tests and 20 Supabase-adapter
  tests passed (82 total).
- Coverage passed for domain/application and every runtime module. The offline data layer remained
  above its 90% line and 75% branch thresholds.
- Entity generation, full-feature generation, feature registration, Drizzle journal validation,
  bundled local migrations and migration immutability fixtures passed.
- Codex and Claude Code protected-path, hook and workflow-skill parity passed.
- Offline Expo dependency comparison passed. Fail-closed production Metro exports completed for
  Android and iOS; web is excluded from release output.
- A clean Android prebuild completed and the generated Gradle settings passed the SQLCipher check.

The new tests cover explicit revocation message mapping, ordinary `42501` retry behavior,
evidence upload and retention, reject resolution, cache/key destruction, device unlock, authenticated
session restoration, server-time verification refresh and distinct local-integrity failures.

## Required CI/device verification

This host has neither Docker nor the Supabase CLI, so the new forward migration, generated database
type diff, 51 pgTAP assertions, authenticated HTTP contract suite and two-connection commit-order
test were not executed here. The required CI workflow runs the primary stack on PostgreSQL 17 and
repeats the database suite on PostgreSQL 15. The first green CI run is the authoritative remote
database verification.

The host also has no Android emulator or iOS simulator. CI checks the Android SQLCipher prebuild,
but a release still requires physical-device verification of SQLCipher, SecureStore key protection,
biometric/device-credential unlock, the five-minute idle lock, revocation evidence upload and final
database/key destruction on both supported platforms.

Live hook trust, managed permission enforcement and CODEOWNERS branch protection must be enabled in
the destination repository. For a solo maintainer, keep required code-owner approval disabled until
a second maintainer can approve pull requests; keep the verification status check required.
