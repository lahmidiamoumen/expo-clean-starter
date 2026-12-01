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

For data-shape-only changes, update the typed spec and run `pnpm entity:generate`. Renames require `renamedFrom`; destructive changes require an explicit reviewed migration.
