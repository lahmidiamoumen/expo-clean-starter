# Adding a feature

Start with the behavior you need.

- For a new data shape, add a typed entity spec, run `pnpm entity:generate`, and connect its generated model to the behavior that needs it.
- For a remote read, follow `SupabaseMembershipRepository.list` and reuse the existing port when possible.
- For a local read-only screen, subscribe to the repository's local snapshot and render it without a write use case or sync handler. `StockCatalogList` is the reference.
- For an action on existing data, follow `recordStockAdjustment` from its ViewModel through the use case.
- For a new append-only feature that must accept writes offline and replay them later, run `pnpm new:feature Notes`. It refuses overwrites and creates a typed entity spec, domain policy/error, repository port, use case, Drizzle local store, offline repository, a small feature handler using the shared outbox runner, fake remote, ViewModel, screen, DI factory, registration and executable contract/unit/offline tests. It also regenerates the schema registry and forward SQLite migration. Do not use it for a read-only feature.

The shared `OutboxSyncRunner` owns ordered upload draining, retry/rejection handling and outbox completion. `applySyncPage` commits feature changes and the cursor in one transaction. Feature handlers supply decoding, remote upload, and local accepted/rejected updates. The stock sync adapter keeps stock-specific authorization, evidence and snapshot rules.

Growing local lists use the shared `WindowedList` contract backed by a feature repository query. It reads local data and does not fetch remote pages. The separate toolkit in `shared/data/paging/remote` is optional, unwired starter code; use it only for a feature whose requirements need on-demand server paging. Do not add it to the default `FeatureContext` or generated features. The feature data factory owns its integration, including UI load-state projection.

The generated slice is intentionally usable only in preview. Before enabling it in a Supabase or custom backend build:

1. Define real domain invariants and error mapping.
2. Add the remote table/API, tenant authorization and independent negative tests.
3. Implement a remote source with stable-operation idempotency and resumable pulls where needed.
4. Instantiate the shared contract suite against both fake and production adapters.
5. Review conflict, retention, projection and compaction behavior.
6. Run `pnpm verify`, inspect the migration and obtain code-owner review.

## Removing a feature safely

Feature registration is build-time composition, not a per-user plugin install. `feature:registry` includes every registration file; removing one excludes that runtime from the generated registry, but it does not remove tables created by applied migrations or resolve that feature's outbox records.

After removing the feature's registration and repository references, run `pnpm feature:remove:check <module-name>` and `pnpm verify:fast`. The check is non-destructive and repository-only; it does not replace the migration immutability gate or establish that installed devices have drained their queues.

- For a feature that has never shipped with persistent user data, remove its registration and generated code, then regenerate the registry. Existing migration history remains immutable.
- For a shipped feature, do not simply delete its registration, schema, or sync handler. First stop accepting new writes while keeping the feature's data and sync/recovery owner available. Let pending work reach a server decision, and require the existing evidence/review flow for quarantined work; never delete either state as cleanup.
- Before removing that compatibility owner, define the data retention/export decision and the supported upgrade path for users who skip releases or update while offline. If an old database can still contain pending or quarantined work, keep a reader/recovery path for it or migrate it into an explicit archive that the app can still inspect. Do not silently strand it.
- Only after that path is covered, add a forward-only migration for any approved local data removal and update the generated registry. Test an upgrade from the previous database version with feature rows plus pending and quarantined outbox entries. Keep the migration and its test after release.

The starter has no generic retirement switch or drain gate today; implement and test that behavior as part of the feature-specific retirement task. Until then, the safe default is to keep the feature registered and its data intact. Removing it from a build is supported only when that build cannot encounter persisted data or unresolved work from that feature.

For data-shape-only changes, update the typed spec and run `pnpm entity:generate`. Renames require `renamedFrom`; destructive changes require an explicit reviewed migration.
