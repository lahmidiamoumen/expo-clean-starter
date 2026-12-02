# ADR 0001: Starter boundaries and deferrals

**Status:** Accepted

## Context

- `FeatureRegistration` selects preview or Supabase factories in `composition-root`; the generated registry discovers registration files.
- `FeatureFactory` supplies a feature schema and runtime. `openWorkspace` assembles selected schemas, while the SQLite migration chain is global and immutable.
- The shared outbox stores tenant-scoped operations by `kind`; the shared runner handles FIFO transitions and feature handlers own operation-specific reconciliation.
- Dependency-cruiser enforces the current import boundaries, including pure `shared/domain` and no feature-to-feature private imports.

## Decisions

- Keep `FeatureRegistration` and `FeatureFactory`; add no umbrella module manifest unless an audit finds repeated wiring they cannot express.
- Defer public API snapshots and generated CODEOWNERS until modules have independent consumers and ownership data.
- Defer combinatorial UI screenshot matrices; keep UI checks focused on required accessibility and theme behavior.
- Defer a translation seam until multiple locales are in product scope; defer a theme catalog until shared UI has theme variants to verify.
- Keep remote paging optional and unwired; integrate it only through a feature with a real on-demand paging requirement.
- Treat shipped-feature retirement as a staged data and outbox lifecycle. Removing a registry entry does not remove migrated tables or resolve local outbox work.
