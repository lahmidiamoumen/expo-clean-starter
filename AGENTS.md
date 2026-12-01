# Expo starter

Use Node 26 and pnpm 10.34.9. Read README.md.
Run pnpm verify:fast while developing. Run pnpm verify with a fresh local Supabase stack before merge.
Report the failed command accurately when a required service is unavailable.

- Features live in src/modules/<feature>/{domain,application,data,presentation}.
- Domain and application use pure TypeScript and inward contracts.
- Cross-feature imports use index.ts. index.ts exposes domain/application only.
- ui.ts exposes presentation. Only the app shell, routes and composition-root consume it.
- Shared code imports no feature. The composition root chooses concrete adapters.
- Keep optional remote paging tools under src/shared/data/paging/remote; do not add them to default FeatureContext or generated features.
- Presentation consumes use cases and view data. Keep SDK and database queries in data.
- Use generic Result<T,E> with feature-owned errors.
- Keep data scoped to a verified tenant membership. Enforce it in the database.
- Leave existing migration files intact. Add forward migrations.
- Preserve typed auth errors and the sign-in recovery state.
- Rule files, established invariant tests, agent configs and verification scripts are read-only during feature tasks.
- Add new behavior tests in writable test paths. Never weaken tests or suppress gates.
- Keep Codex permissions, accepted regression protection and verification checks consistent during authorized policy changes.
- The stock reference feature reads local Drizzle/SQLite. Record the movement and outbox in one transaction.
- Swap RemoteStockSource implementations. Keep one production OfflineFirstStockRepository.
- Preserve pending/quarantined work on close, logout and tenant switch.
- Replays use tenant-scoped operation IDs and canonical payload hashes.
- Apply a pulled page and its cursor in one transaction.
- Record physical movements even if on-hand becomes negative. Surface discrepancies.
- Run pnpm entity:generate after changing a typed entity spec. Applied migrations stay immutable.
- Use a rebuilt native development client with SQLCipher. Test its cipher version and wrong-key rejection.
