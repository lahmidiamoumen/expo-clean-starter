# Verification — 2026-11-28

This repository is a reusable Expo starter. The stock feature remains a reference example;
this maintenance pass adds no business workflow.

Checks use Node 26.13.1 and pnpm 10.34.9 on Windows.

## Local evidence

`pnpm verify:fast` completed successfully on the final source tree (exit 0).

- 111 application tests pass: 41 real SQLite offline, 45 unit/component and 25 adapter tests.
  Domain/application, offline and per-module coverage gates pass.
- Five static migration tests reject missing/disabled RLS, misleading comments and function
  bodies, unsafe schema moves and dynamic migration execution. Migration lint also runs in
  the edit and Stop hooks without Docker. It checks RLS flags, not policy correctness.
- Typed ESLint, TypeScript, dependency boundaries, suppression checks and formatting pass.
  Function/file size limits and coverage thresholds remain unchanged.
- All 31 dependency-rule negatives, lint/type/suppression negatives, entity and feature
  generators, migration immutability fixtures and Drizzle checks pass.
- Knip exits successfully without configuration hints. The local Expo entry delegates to
  expo-router/entry; Android and iOS Metro exports pass with synthetic public backend values.
  These exports do not test a real backend or native encryption.
- Earlier disposable Android prebuild checks confirmed SQLCipher configuration. Physical
  device verification has not been performed on this host.

## Maintenance changes

Prettier is pinned and checked by fast/full verification. Generated artifacts, immutable
migration history and dependency patches are excluded from formatting. Generator templates
emit formatted source. The Drizzle Kit update is excluded from Dependabot's quality group
because its exact-version declaration patch needs separate review.

Unused Claude configuration and the duplicate workflow skill are removed. Codex protects
accepted regressions listed in .agents/regression-tests.json; new test files remain writable.
CODEOWNERS covers patches and formatting configuration. Forks must replace the owner handle.
Permission enforcement must still be checked in a fresh managed Codex session.

A forward migration removes the unused actor-argument and payload-review public RPCs.
The workspace key uses one current storage slot, with no v1.0 migration branch. Unuploaded
revocation evidence stays encrypted until upload is acknowledged or explicitly deleted.

## Outstanding gates

The default Node installation now resolves to 26.13.1 and the Stop hook passes (exit 0).
The corrected default PATH also resolves pnpm 10.34.9; fast verification passes with both installed tools.


`pnpm db:types` fails at `supabase gen types typescript --local --schema public` because
`//./pipe/docker_engine` does not exist. Full `pnpm verify` also fails at this database-generation step and requires a fresh local Supabase
stack. Database type comparison, pgTAP, authenticated HTTP contracts and the two-connection
commit-order test remain unverified on this host. The declared types were updated for the
forward migration and missing enum constants; exact generated output still needs this gate.

The four existing Dependabot action PRs were inspected without merging. Their setup steps
succeeded; logs show failures in base SQL test quoting and generated-type drift. The SQL
quotes are corrected locally. Require green CI against these changes before merging them.

A rebuilt SQLCipher development client must verify cipher version, wrong-key rejection,
PIN/passcode and biometric unlock, enrollment changes, offline restarts and revocation cleanup
on Android and iOS before an application release. This Windows host has no usable adb or iOS
simulator. Application identity, backend operations, signing and store acceptance belong to adopters.

The pinned Drizzle Kit patch changes declarations to import Zod's v3 compatibility types;
its runtime and migration format are unchanged. The earlier production dependency audit
reported zero high/critical findings and four moderate findings in Expo test/build tooling.

## Workflow benchmark, 2026-11-29

Fixed task in a disposable copy: add a server-owned ReferenceNote with a UUID and text field
using the entity generator. The dated run added 11 handwritten spec lines and 480 generated
lines (491 net). The Drizzle migration snapshot accounts for 434 lines.
The runtime duplication scan reported 0.00%. Dependency Cruiser reported zero cross-layer
violations and one orphan: the new domain type had no consumer in this data-shape-only task.
The benchmark output stays outside the starter.

For a rule comparison, use the same starting revision, task, model and verification commands
with one workflow instruction removed. Record handwritten and generated lines separately,
duplication, boundary errors and whether the behavior works. This run establishes a baseline;
it does not isolate the effect of any individual rule.
