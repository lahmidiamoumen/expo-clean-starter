# Expo Clean Offline Starter

One repository per application. Expo SDK 58, Node 26, Drizzle over Expo SQLite,
Clean Architecture by feature, pure domain policies, and ViewModel hooks.

This is a general-purpose starter for public reuse. `stock` is a reference feature showing
an append-only ledger and a server-owned catalog. Its role names, negative-stock policy and
review workflow are example business decisions. New applications own those decisions in their
own modules. Shared database, outbox, scheduling, error-reporting and UI code imports no example module.

The shell and workspace runtime are feature-neutral. Generated registrations provide a title,
schema, UI runtime and synchronization lifecycle; the composition root injects them without a
service locator. Choose a starting point by behavior in [Adding a feature](docs/adding-a-feature.md).

In the reference slice, the production repository is OfflineFirstStockRepository. It always reads local SQLite.
SupabaseStockSource and InMemoryStockSource implement RemoteStockSource for synchronization.
A future API replaces that remote adapter. Domain policies, the SQLite repository and the screen
keep their contracts.

## Start with a native development build

Use Node 26 and pnpm 10.34.9, Android Studio for Android, or macOS/Xcode for iOS.

```sh
git init
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm verify:fast
pnpm android
```

Before publishing an application, replace the example app identity in `app.json` and follow
`docs/releasing.md`. The included EAS profiles contain no project ID, credentials or store submission.

For iOS use pnpm ios. After the first native build, pnpm start launches the development server.
The Expo SQLite plugin enables SQLCipher, so rebuild the native client after changing plugins.
Expo Go lacks SQLCipher. Production release export is native-only (Android and iOS). The optional
web development shell deliberately refuses to open an encrypted offline workspace and is not a
supported production target.

Development preview requires `EXPO_PUBLIC_BACKEND=preview` and `__DEV__`. Choose Open preview,
select Example workspace, and open Inventory example. Preview uses the same SQLite repository
and a fake remote scoped to that application process. Supabase mode persists and reopens the
same encrypted database across process restarts.

Use the Verify SQLCipher button in a development build. It checks cipher_version and verifies
that a database containing a value rejects a different key. It deletes only its temporary probe file.

Missing release configuration produces an error screen. Release export also checks for a Supabase
backend, HTTPS URL and publishable client key.

## Feature layout

```text
entity-specs/stock.entity.ts
src/
  modules/
    auth/{application,data}
    tenancy/{domain,application,data}
    stock/
      domain/                 StockItem, StockAdjustment, StockAdjustmentPolicy
      application/ports/      StockRepository
      application/use-cases/  RecordStockAdjustment
      data/local/             Drizzle schemas, mapper, StockLocalStore, reconciliation
      data/remote/            RemoteStockSource, SupabaseStockSource, InMemoryStockSource
      data/sync/              StockSyncEngine
      data/                   OfflineFirstStockRepository
      presentation/           useStockViewModel, StockScreen
      index.ts                Public domain/application contracts
      ui.ts                   Public presentation exports
  shared/
    domain/Result.ts
    data/database/            Encrypted database factory, bundled migration runner
    data/sync/                Outbox schema and foreground/connectivity scheduler
    data/supabase/            Auth storage, bounded HTTP, client lifecycle, generated types
  composition-root/           Generated feature registry, schema assembly and dependency wiring
app/                          Thin Expo Router entry points
src/presentation/             Thin cross-feature shell workflows
drizzle/                      Forward SQLite migrations and snapshots
supabase/                     Remote migrations and independent policy tests
tests/{unit,offline,invariants,adapters,integration,fakes}
tooling/                      Typed entity validation, rendering and migration generation
```

The shared sync layer includes `OutboxSyncRunner` for bounded, ordered uploads and
`applySyncPage` for atomic feature-page plus cursor commits. Feature handlers own payload decoding,
remote calls and feature-table reconciliation. The stock adapter also owns its evidence and snapshot
rules.

Shared code imports no feature. The composition root assembles the schemas and injects them
into the shared database factory. Domain has no framework imports. Application consumes inward
ports. Screens consume application contracts and expose actions through a ViewModel hook.
Other modules import index.ts. Only the shell, routes and composition root import ui.ts.

StockAdjustment is append-only and CatalogItem is server-owned reference data. Both were implemented
before extracting their common model/schema generation. The catalog has no client write operation.

## Offline and sync guarantees

A successful record() has committed the movement, its balance projection and its outbox entry
in one SQLite transaction. A screen observes that local state with useSyncExternalStore. Remote
acknowledgement is a separate milestone. Negative on-hand raises a discrepancy and retains the
physical movement.

Each database and recoverable SecureStore key is namespaced by backend, user and tenant.
Logout and tenant switching stop the scheduler, wait for the bounded in-flight request, close
the connection and release the in-memory database handle. They retain unresolved data and keys.
The app can reopen the saved workspace while offline. After 24 hours since membership verification,
local editing becomes read-only. A clock rollback also locks editing.
The persisted clock high-water mark keeps that lock until successful online verification.
Device time is an advisory offline control; elapsed time while a device is powered off cannot
be established reliably from its wall clock. Server authorization always checks membership.

The catalog UI pages through active items, while write validation looks up the requested item
independently of the visible page. Archived items are excluded from the action list.
The shared windowed-list contract reads only from the local database. Its query window grows as the
user scrolls, so query work grows with scroll depth; this is the current limit for very large local
lists. The optional server-paging toolkit lives under `src/shared/data/paging/remote`; it is not
wired to `WindowedList` or the UI load-state projection, and it is not injected into every feature
context. A feature whose requirements need on-demand server pages can integrate it through its data
factory. Migration 0008 created `remote_keys`, which remains in the schema because applied migration
history is immutable. The toolkit supports stale-stream refresh decisions and atomic row-plus-cursor
commits. Each store invalidation still runs one local list query, even when it only changes sync
status; snapshot equality prevents a no-op re-render but not that query. Each windowed-list source
performs its first local query synchronously when the source is created, so its initial snapshot
already reflects that read before a subscribing screen renders. A later refresh failure preserves
the last successful rows and exposes the read error. Device-level loading and empty-state behavior
has not yet been checked. The optional toolkit currently has about 240 source lines and 450 test lines;
count them as starter infrastructure, not product lines. Migration 0008 adds a small fixed schema
cost to each database. Review its design when a requirement needs on-demand server paging. That
review trigger does not require an existing downstream production app.

Sync starts on workspace entry, reconnect, foreground and a jittered five-minute foreground safety poll.
A manual Sync now action is also available. Each pass handles a bounded batch. The scheduler lives
with the workspace rather than the screen's render state. OS background execution is not required.
Each pass drains up to 20 batches, yielding between batches. Status stays `syncing` when that
budget is exhausted. `online` means a catch-up poll found no further work at that point.
Outbox entries have a feature/version discriminator and a durable enqueue sequence. A malformed
stock payload is quarantined individually. Other feature kinds are left for their registered owner.

Authenticated Supabase workspaces check `public.app_compatibility` before syncing. Maintain its
`minimum_version` with a service-role database operation when a release requires older clients to
stop syncing. The check runs in the background: cached reads and queued local writes remain
available, while an incompatible client pauses uploads and shows the queued count. A failed network
check does not block workspace startup or local reads. Development, staging and support users can
open the Diagnostics screen and explicitly share a summary that excludes user IDs, tenant IDs,
operation payloads and remote cursors.

Remote writes verify actor identity, tenant membership, field validity and a canonical payload hash.
The idempotency key is (tenant_id, operation_id). A transactional counter row orders changes until
commit. Client reconciliation applies each pulled page and its cursor atomically. Receipts and pull
pages may contain the same operation, which is counted once.

Local confirmed and pending balances are separate. Server snapshots carry a cursor and compact the
local confirmed ledger after it grows past 1,000 rows. Replacement requires no pending upload and a
complete server reconciliation for quarantined operations. Unresolved quarantine is retained; after
the evidence receipt is stored, a user can dismiss its local movement while the server evidence stays.
Replacement is checked again after the request returns and retains live data if a new write arrived.
The Supabase adapter fetches snapshots in ordered pages of 200 items at a fixed revision. A
concurrent server change invalidates the download, leaving the local snapshot intact for retry.
Snapshots are bounded to fewer than 50,000 items; larger datasets require a staged snapshot adapter.
Local snapshot inserts use batches within the final atomic replacement transaction.
The server records a separate `received_at` timestamp on operations and changes.

## Revocation and owner review

Rejected revoked-actor operations move into quarantine. Their original actor, payload and operation
ID remain intact as encrypted evidence, while normal cached inventory is removed from view. A known
revocation blocks local editing. Idempotency conflicts and permanently invalid operations are also
retained for review.

Only an explicit server `revoked` response activates offboarding; an ordinary SQL permission failure
remains retryable. The device submits rejected evidence under its authenticated actor. Owners inspect
immutable server evidence by ID and append one final approve/reject decision. A rejection removes the
local pending contribution when its resolution is pulled. On confirmed revocation normal cached data
is hidden immediately. If evidence upload succeeds, revoked operational data and its key are destroyed;
if evidence cannot upload, encrypted evidence is preserved until its receipt is acknowledged.

Supabase workspaces require enrolled device authentication at cold start and after five minutes idle.
The app covers sensitive UI while backgrounded. Offline editing remains limited to 24 hours after a
successful authenticated exchange; server time is preferred and capped at local receipt time to avoid
future-clock lockout.

Share evidence references exports only server evidence and operation IDs, never an owner-authored
replacement payload. Trusted owner tooling calls `get_stock_evidence(evidence_id)` and then
`decide_stock_evidence(evidence_id, outcome)`. Repeating the same decision is safe; changing a final
decision is refused and the original reviewer audit is never overwritten.

## Connect Supabase

Install Docker and Supabase CLI 2.75.0, then run supabase start.
Open Studio from supabase status and create a confirmed email/password user.
Provision the first workspace and server-owned catalog with trusted administration:

```sql
insert into public.tenants(name) values ('Workspace') returning id;
insert into public.memberships(user_id,tenant_id,role)
values ('USER_UUID','TENANT_UUID','owner');
insert into public.stock_items(tenant_id,item_id,name)
values ('TENANT_UUID',gen_random_uuid(),'Catalog item');
```

Replace the UUID placeholders with actual IDs. Roles are owner, pharmacist and staff.
Owners and pharmacists record movements. Staff can read. Archive reference items by setting
active=false so a change is published. Direct item deletion is refused while its tenant exists.

Set EXPO_PUBLIC_BACKEND=supabase and the URL and publishable/anon key in .env.local, then restart
Metro. Use a reachable local API URL on devices. Android emulator host access commonly uses
http://10.0.2.2:54321. Native sessions use SecureStore and refresh follows AppState. Requests are
bounded to 15 seconds. Invalid sessions expose Sign in again; queued stock records survive.
Opening a saved workspace first requires a matching Supabase session; the saved principal alone is
never authority. Native session storage splits large strings into small SecureStore chunks and publishes a new
manifest only after its chunks are written. Failed writes retain the previous readable value.
After upgrading from hostname-scoped session storage, sign in once to open the existing encrypted
workspace. Saved workspace data and pending operations remain under their existing database namespace.

The forward remote history includes the starter's pre-tenancy sample table so an existing database
can migrate safely, then removes that table in a later migration because it is not part of the public
runtime model. Production applications must retain applied history and add forward migrations rather
than deleting or rewriting already deployed SQL.

## Add or change an entity

For an append-only feature that queues offline writes for replay, run:

```sh
pnpm new:feature Notes
```

It emits the domain policy, port, use case, local schema/store, offline repository, outbox sync,
fake remote, ViewModel, screen, explicit DI factory, registry entry and executable contract tests.
It refuses to overwrite files. The generated feature is enabled in preview only; production remote
authorization remains an explicit reviewed decision. See `docs/adding-a-feature.md`.

For an entity inside an existing feature, create another typed spec as described below.

Create another *.entity.ts in entity-specs. It exports defineEntity({...}) or an array.
The supported behaviors are append-only and server-owned.

```ts
import { defineEntity } from '../tooling/entity';
export default defineEntity({
  name: 'ReferenceNote',
  module: 'notes',
  table: 'reference_notes',
  exportName: 'referenceNotes',
  behavior: 'server-owned',
  idField: 'id',
  fields: { id: { type: 'uuid' }, text: { type: 'string' } },
});
```

Run pnpm entity:generate. The command generates pure domain types, Drizzle schemas, schema
registration in the composition root, a new local migration and its snapshot, and the bundled SQL.
Repeated generation produces no extra migration. Generated models/schemas may be regenerated.
Handwritten domain policies, ports, adapters, projections and ViewModels remain separately owned.

For a field rename declare renamedFrom with its old field name. The generator emits ALTER TABLE
RENAME COLUMN and the fixture proves an existing value survives. It refuses an undeclared removal,
identity change, table removal, or combined rename/type change. Intentional destructive changes need
a reviewed migration. Old migration files are kept intact. Domain-specific use cases and remote
schema/RLS changes remain explicit code review work.

pnpm entity:check compares spec snapshots, generated files and the current Drizzle schema with
the committed migration snapshots. pnpm new:use-case Name scaffolds a focused port, orchestration
and contract-test starting point. Connect new behavior to a real entry point so dead-code checks pass.

## Verification commands

- pnpm verify:fast runs Codex policy checks, static migration RLS lint, formatting, route checks, suppression scan, full module boundaries,
  typed lint, type checks, domain/application coverage, real SQLite repository/sync tests,
  API-adapter tests, generator checks, Drizzle checks and all negative fixtures.
- pnpm verify adds Supabase type regeneration/diff, pgTAP, authenticated HTTP source contracts
  and a real two-connection commit-order test against a running local stack.
- pnpm format formats handwritten source and tests. Static RLS lint requires explicit table DDL; it does not verify policy correctness. Live database checks remain required.
- pnpm db:types regenerates public database types after local remote migrations are applied.
- pnpm db:local handles a manually changed local schema through Drizzle and bundles new SQL.
- pnpm export:release checks deployment configuration before native Android/iOS Metro export.

Every module inherits domain/application coverage thresholds. A combined coverage gate rejects
runtime files omitted from instrumentation and applies a minimum to every module's data layer.
The offline suite also enforces 90% line and 75% branch coverage. Regression fixtures prove that
an uncovered new module is rejected. Sanitized error reporting emits module and static failure
codes; bind `shared/data/reportError.ts` to an application's telemetry sink without logging payloads.

SQLite tests use Node's real SQLite engine through Drizzle's Expo driver protocol. They test
atomic rollback, restart, lost acknowledgements, duplicate replays, tenant isolation, read-only
expiry, in-flight shutdown and quarantine. Remote source contracts run against both the fake and
the real Supabase adapter when the local stack is available. Independent pgTAP tests cover every
public table's RLS flag, tenant/role isolation, idempotency and audited owner review.

## Agents and CI

AGENTS.md and .agents/skills/feature-workflow guide Codex.
Codex hooks call the same verifier. Edit checks defer only orphans and unresolved imports;
Stop and CI enforce the complete graph. Stop continuation has a five-attempt limit and reports
failure after that limit. CI remains the merge gate.
Edit hooks lint changed files when the harness supplies their paths, with cached lint as a fallback.
Successful architecture/generator fixtures are cached locally by their inputs; CI reruns them.

Policy files, invariant tests and accepted regressions in .agents/regression-tests.json are read-only during feature work. New test files,
entity specs and migrations remain writable. A maintainer protects accepted tests during review. CODEOWNERS uses @lahmidiamoumen for review; forks must replace this handle with their own maintainer or team.
Enable required code-owner review and the verify status check on your repository.
Migration checks compare shipped SQL/snapshots with committed checksums and compare existing
migrations with the PR/push base in CI. New forward migrations remain writable. GitHub Actions
are pinned to commit SHAs. Keep the original migration history when adopting an already installed app.

The expanded permission probe must be run in each actual agent sandbox. Hook trust must be
reviewed in Codex /hooks. scripts/agents.mjs checks protected paths, accepted regressions and hook wiring. See VERIFICATION.md for observed results and checks that still require a native device
or Docker-enabled environment.

## Project governance

MIT licensing, contributing guidance, security reporting, support expectations, issue forms,
pull-request checks, Dependabot configuration, compatibility notes and release guidance are included.
The starter is mechanically complete as a reusable baseline; an adopter still owns application
authorization, privacy/regulatory requirements, backend operations, native-device acceptance and store release.

## References

[Drizzle Expo SQLite](https://orm.drizzle.team/docs/connect-expo-sqlite) ·
[Expo SQLite](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/) ·
[Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)
