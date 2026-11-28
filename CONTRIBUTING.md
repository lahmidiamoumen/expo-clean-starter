# Contributing

Use Node 26 and the pinned pnpm version. Create a focused branch, add tests with behavior changes, and run `pnpm verify:fast` before opening a pull request. Run `pnpm format` before committing; `pnpm verify:fast` enforces formatting and checks exposed migration tables for RLS without Docker. Database changes are forward-only: never edit an applied migration. Security, authorization, architectural rules, agent hooks and their invariant tests require code-owner review.

For a feature, prefer `pnpm new:feature PascalCaseName`, then replace its preview remote with an application-specific adapter and independently reviewed authorization policies. Keep routes thin, domain code framework-free, UI reads local state, and commits atomic with their outbox entry.

Pull requests should explain the user-visible change, migration impact, offline behavior, authorization impact and evidence from tests. Do not include secrets, production data, generated build folders or disabled checks.

## Branch protection and CODEOWNERS

`.github/CODEOWNERS` routes reviews for protected test harnesses, migrations and verification scripts. GitHub does not allow a pull-request author to approve their own pull request. A single-maintainer repository should therefore leave **Require review from Code Owners** disabled until at least two maintainers have write access. Keep the verification status check required regardless.
