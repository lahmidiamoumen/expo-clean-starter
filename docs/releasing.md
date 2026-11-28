# Releasing an application

Fork the starter and replace its name, slug, scheme, package IDs, icons and support/privacy URLs. Configure EAS ownership/project ID or use local native tooling. Set the Supabase/custom backend, review every remote policy and generate database types. Run `pnpm verify`, a release export, native prebuild checks and tests on representative physical devices.

The CI matrix applies the remote migrations and pgTAP invariants on PostgreSQL 17 and repeats the database suite on PostgreSQL 15. Do not ship a migration until both are green. Verify biometric/device-credential unlock, the five-minute idle lock, revocation evidence upload and encrypted cache destruction on physical Android and iOS devices.

The included `eas.json` separates development, internal preview and production profiles. It does not contain credentials or publish an app. Store signing, privacy disclosures, screenshots, staged rollout, crash reporting and rollback ownership are application-specific release gates.

For a solo-maintainer fork, follow the CODEOWNERS branch-protection note in `CONTRIBUTING.md` so required self-approval does not block every pull request.
