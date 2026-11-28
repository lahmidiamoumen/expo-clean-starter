---
name: feature-workflow
description: Add a feature to this Expo starter using module boundaries, typed ports, tenant policies and executable checks.
---
Write a failing acceptance test. Reuse a port that already captures the behavior.
For a small new operation, run pnpm new:use-case PascalCaseName and adapt its contract.
Keep SDKs in data. Expose only domain/application contracts from index.ts and presentation from ui.ts.
Connect implementations in composition-root. Add new test files without modifying established invariant assertions.
For a new exposed table add a migration and independent authorization cases with tenant and role identities.
Apply migrations to local Supabase, run pnpm db:types, and review the generated diff.
Run pnpm verify:fast and then pnpm verify against local Supabase.
Report unavailable checks accurately. Stop hooks provide feedback; required CI decides merge eligibility.

Use pnpm format for handwritten source. Fast verification checks formatting and migration RLS without Docker.
Accepted regression files are listed in .agents/regression-tests.json and protected by .codex/config.toml. Add new behavior in new test files; a maintainer registers accepted tests during review.
