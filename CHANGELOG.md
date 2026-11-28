# Changelog

## 1.1.0 - 2026-11-28

- Distinguished explicit membership revocation from ordinary PostgreSQL permission failures so a deployment error cannot mass-quarantine offline operations.
- Added immutable rejected-operation evidence, append-only owner decisions, explicit reject resolutions and bounded evidence retention.
- Added confirmed-revocation cache removal, encrypted evidence-only fallback, database/key destruction and enrolled device authentication with an idle lock.
- Refreshed the offline verification clock after every authenticated exchange using server time and exposed integrity failures separately from network outages.
- Added bounded change retention with cursor-expiry recovery, removed the unpaged snapshot RPC, slowed safety polling and made release export native-only.
- Consolidated protected agent paths, expanded CODEOWNERS, added PostgreSQL 15/17 CI coverage and moved protocol identifiers behind one module-owned definition.

## 1.0.1 - 2026-11-27

- Removed the legacy sample table with a forward migration and moved the generic RLS assertion into the tenancy suite.
- Removed empty layer-first directories and aligned the auth port name with the other repository ports.
- Documented CODEOWNERS behavior for solo-maintainer repositories.

## 1.0.0 - 2026-11-27

- Feature-first Clean Architecture with ViewModel hooks and pure domain policies.
- Encrypted Drizzle/Expo SQLite single source of truth, durable outbox and offline-first repositories.
- Generic feature registry, composition root and tested feature generator.
- Supabase reference adapter with tenancy, RLS, idempotency and database contract tests.
- Codex/Claude guidance, mechanical architecture gates, negative fixtures and CI.
