# Architecture

The dependency direction is `presentation → application → domain`; data implements application ports, and only the composition root constructs concrete dependencies. Domain imports no React, Expo, SQLite, Drizzle or HTTP SDK. The shell knows only generic workspace features.

The local encrypted database is the UI's single source of truth. A successful offline write atomically commits the domain record, projection and stable outbox operation. Synchronization later pushes through a feature-owned remote-source port and reconciles server changes back into SQLite. Replacing Supabase therefore replaces the remote adapter, not the repository or UI.

Dependency injection is explicit constructor/factory injection. There is no service locator or decorator reflection. `featureRegistry.generated.ts` discovers reviewed registrations, `openWorkspace` composes their schemas and runtimes, and each generated `create*Feature` factory owns its concrete graph.

Authentication restores an encrypted workspace only when the stored backend session matches the saved user. A confirmed remote revocation hides cached operational data immediately, preserves only encrypted rejected-operation evidence while upload is unavailable, and destroys the tenant database and key after evidence is acknowledged. Unuploaded evidence remains encrypted until upload or explicit deletion.

Cross-feature domain/application imports use the target module's `index.ts`. Presentation exports live in `ui.ts`; only the shell and composition root may consume them. Shared code imports no feature.

`SignIn`, `WorkspaceScreen` and `HomeScreen` intentionally remain in `src/presentation`: they are shell workflows, not feature screens. They coordinate authentication, membership selection, encrypted-workspace lifecycle, storage diagnostics and generic registered features. Moving them into `auth` or `tenancy` would force an inner feature module to depend on outward shell contracts. Feature-owned screens, such as the inventory example and generated slices, remain behind each module's `ui.ts`.
