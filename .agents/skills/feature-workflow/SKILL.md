---
name: feature-workflow
description: Add behavior to the Expo starter using existing feature boundaries and executable checks.
---

- Search with rg first. Name the existing pattern and the files that use it.
- Write a failing behavior test. Make the smallest change that passes it.
- Require two current call sites before adding a reusable abstraction, dependency or helper file. Add required tests and migrations in their designated paths.
- Delete redundant code first. Report net lines and what you removed.
- Use descriptive names, explicit state and readable control flow.
- For screen changes, name the gesture, visible result and source of truth. Exercise the gesture through the screen and check generated examples.
- Use FlatList for lists that can grow beyond about 50 rows. Check query count and index use for SQLite-backed lists.
- Run pnpm verify:fast while developing and pnpm verify with fresh local Supabase before merge. Report failed commands.
