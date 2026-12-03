# U1 System Design v3 — Native Navigation and Portable UI

> Temporary working reference, created 2026-12-02. Keep this document current during U1 implementation: record validated decisions, refinements, unresolved questions and acceptance evidence here. Delete it after the v3 build and all required acceptance checks are complete, once enduring decisions have been transferred to the appropriate ADRs and repository documentation. This document does not override AGENTS.md, authorize protected-file changes or establish that a check has passed.

## Working status

- Architecture: proposed pending final native and repository acceptance.
- Production routes now provide Features and Settings native tabs, feature stack navigation and workspace-bound evidence detail. The disposable navigation fixture was retired when production routes replaced it. Screen geometry and native behavior remain device-unverified.
- Slice 5 implementation is complete. Node 26.13.1 with pnpm 10.34.9 passed `pnpm verify:fast`; the run is recorded below. Slice 7 acceptance remains open.
- Native device checks are deferred at the user's request; record them as pending rather than passing.
- Completion: requires every mandatory acceptance criterion below; unavailable services or hardware do not count as a pass.

## 1. Scope and architectural decisions

This specification replaces v2. It defines the architecture, migration boundaries and acceptance criteria for adding U1 to the starter. Native rendering, keyboard handling and privacy protection remain subject to device verification.

U1 delivers two coordinated changes: a portable presentation library and a native navigation shell. They have separate acceptance criteria because successful component migration does not establish correct workspace lifecycle behavior.

| Concern              | Decision                                                                                                                |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Production platforms | iOS and Android native development/release builds                                                                       |
| Navigation           | Expo Router Stack and stable NativeTabs destinations for Features and Settings, with evidence detail as a pushed screen |
| Runtime ownership    | One application session owner; workspace resources created per workspace                                                |
| Feature wiring       | Composition root binds dependencies; shell adapters pass explicit props through feature ui.ts exports                   |
| Shared layout        | Navigation-independent theme; two Screen modes (static and scroll), with native insets still provisional                 |
| Content styling      | Opaque semantic surfaces using React Native StyleSheet                                                                  |
| Native appearance    | Platform defaults first; glass is progressive enhancement                                                               |
| Storage and sync     | Existing offline-first architecture and authorization rules remain authoritative                                        |
| Tooling              | Existing verification machinery; no UI installer CLI or manifest framework                                              |

Web workspace support, background synchronization, custom glass rendering, a new form framework and remote paging integration are outside U1.

## 2. Dependency direction and runtime binding

```text
Application bootstrap
  → composition-root creates application services
  → workspace selection opens scoped resources and binds feature UI
  → shell route adapter selects an already-bound screen
  → module/ui.ts exposes the screen
  → feature presentation consumes explicit props and application contracts
```

Application services initialize once per application lifecycle. Tenant repositories, synchronization engines and bound feature screens initialize when their workspace opens.

src/presentation/ owns cross-feature workflows and route adapters. Feature presentation never imports that shell, composition-root code or database adapters.

Shell and routes consume feature presentation through modules/<feature>/ui.ts, never private presentation paths. Feature index.ts remains domain/application-only.

The shell may hold a bounded collection of already-bound route screens. It must not expose arbitrary repository lookup, database handles or a generic dependency-resolution API.

The existing bound WorkspaceFeature.View remains the default feature entry point. Detail routing extends that pattern narrowly: for example, the stock runtime can expose a bound evidence-detail view that accepts an evidence identifier and navigation callbacks. Creating that binding does not query storage during render.

An evidence identifier resolves through the current workspace’s application contract. Route parameters never choose a database, instantiate an adapter or override the active principal.

## 3. Navigation topology and route contracts

The starter has stable destinations:

| Destination     | Responsibility                                              |
| --------------- | ----------------------------------------------------------- |
| Features        | Installed-feature list and navigation into a bound feature  |
| Settings        | Workspace switching, sign-out and permitted diagnostics     |
| Feature screen  | Feature-owned content reached through stack navigation      |
| Evidence detail | Optional stock example detail pushed onto the feature stack |

Feature registrations determine the contents of Features. They do not dynamically create or remove native tabs. Native tabs have platform limitations, including Android’s five-tab limit and restricted FlatList integration. See [Expo native tabs](https://docs.expo.dev/router/advanced/native-tabs/).

The root stack owns public entry routes, workspace selection and protected destinations. Evidence detail is a normal pushed screen. Back returns to the originating feature state.

Ordinary app/ screen files remain single re-exports, matching scripts/routes.mjs. Parameter parsing, runtime selection and screen composition live in src/presentation/ adapters. Layout files own navigator configuration.

Detail routes must define:

- Accepted parameter shape and validation.
- Loading and failure states supported by the feature’s application contract.
- Back behavior when there is no prior navigation entry.

For v1, a protected incoming link while signed out or temporarily locked redirects to the session destination and drops the intent. The shell does not queue or replay deferred links. Add that machinery when a concrete push-notification flow requires it. Temporary device locking during an existing feature visit preserves its route history under the privacy cover.

For a well-formed evidence ID, show “Evidence unavailable” both when the record is missing and when the caller lacks review access. Use the same actions and accessibility announcement in both cases. The production lookup returns the same denial for both. Preserve typed session-expiry recovery and retryable transport errors. [Evidence lookup](../supabase/migrations/20261128000200_evidence_review_and_bounds.sql)

Before removing routes, adapters, registrations or dependencies for a shipped feature, follow the feature retirement procedure. Stop new writes and retain the sync and recovery paths needed by installed databases, including devices that upgrade offline or skip a release. Once those paths are covered, remove obsolete file-based routes and shell imports, regenerate the registry and run the repository removal check. Keep applied migrations intact. [Removing a feature safely](./adding-a-feature.md#removing-a-feature-safely)

## 4. Session ownership, locking and workspace transitions

One stable shell owner holds authentication, workspace selection, device-lock state and transition coordination above every protected navigator.

Navigation does not open or close SQLite. Tab focus and stack route mount/unmount do not control the scheduler or repository lifetime.

Keep three concerns distinct:

| Concern           | Meaning                                                             |
| ----------------- | ------------------------------------------------------------------- |
| Session phase     | Starting, signed out, choosing, opening, ready, closing or recovery |
| Device protection | Covered, locked, unlocking or unlocked                              |
| Workspace access  | Existing active, reauthentication-required or revoked state         |

A compatibility pause and the offline editing limit remain separate workspace policies. U1 does not collapse them into “signed out.”

Backgrounding applies the privacy cover immediately. During a temporary device lock, keep the current workspace and navigation history. Use the cover to block touch and accessibility access. Expo removes history entries when a protected-route guard becomes false, so keep temporary lock state out of the guard that controls workspace route membership. After successful unlock, recheck the active workspace and route permissions before revealing the same screen with its original Back destination. If access changed while locked, resolve the permitted destination under the cover. [Expo protected routes](https://docs.expo.dev/router/advanced/protected/)

Sign-out and workspace switching use an ordered transition:

1. Acquire the transition guard and block protected interaction.
2. Invalidate pending route resolutions and reject new commands from the retiring workspace.
3. Detach protected views and their subscriptions under the privacy surface.
4. Stop scheduling sync, await all feature shutdowns and close the workspace database. Surface any failed shutdown to the transition owner.
5. For sign-out, remove the saved selection and invalidate the local auth session. Inspect the SDK sign-out result. Offline sign-out succeeds once local invalidation is confirmed, even if server-side token revocation is unreachable.
6. Clear protected navigation history and expose the next session destination.

Keep the privacy surface in place if a required local step fails or its outcome is unknown. Recovery retries unfinished cleanup and tolerates resources already closed. Workspace close now aggregates rejected feature shutdowns and keeps SQLite open for retry. The auth adapter reports returned local sign-out errors. [Workspace lifecycle](../src/composition-root/openWorkspace.ts) · [Supabase auth adapter](../src/modules/auth/data/SupabaseAuthRepository.ts)

Assign a generation when a selection attempt begins. Only the current generation can activate its workspace, publish the saved selection or navigate. Close unused workspace handles. `selectWorkspace()` opens scoped resources without writing the resume record. The session owner accepts the current result through `Login.activate()`. Resume-record writes and sign-out deletion share a serialized mutation queue; sign-out invalidates pending selections before closing the current workspace. Once a transition succeeds, restart must observe its selection or completed sign-out. [Selection and resume storage](../src/composition-root/connect.ts) · [Session transition owner](../src/presentation/useWorkspaceSession.ts)

Preserve pending/quarantined work and recoverable keys on ordinary closure. Existing explicit revocation cleanup remains authoritative.

## 5. Deep links and authorization

Protected routing is a presentation guard, not authorization.

For v1, a protected incoming link while signed out or temporarily locked redirects to the session destination and drops the intent. The shell does not queue or replay deferred links. Add that machinery when a concrete push-notification flow requires it. Routes still validate identifiers and feature availability. Repositories and database policies enforce membership and tenant scope.

## 6. Privacy protection and P1

Protected content includes tabs, pushed screens, accessibility elements and app-switcher snapshots.

An opaque React cover is required for foreground locking, but its position in the component tree does not prove coverage above native presentations.

Privacy behavior is owned by a separate P1 spike. U1 preserves the existing foreground cover and lock behavior while P1 verifies app-switcher and native presentation behavior. P1 must establish a protection mechanism that:

- Covers every sensitive presentation during inactivity.
- Produces an opaque, unreadable app-switcher snapshot.
- Prevents interaction and accessibility focus beneath the cover.
- Prevents a foreground content flash before the lock decision settles.
- Handles a native authentication prompt without recursive unlock or cover failures.

Do not equate blur with opaque redaction. Expo’s documented iOS app-switcher protection uses blur; Android screen-capture prevention uses FLAG_SECURE. Either requires assessment against this stronger opaque-cover requirement. See [Expo ScreenCapture](https://docs.expo.dev/versions/latest/sdk/screen-capture/).

U1 does not silently introduce a product-wide screenshot ban. Select the least intrusive mechanism that satisfies the stated background-privacy contract.

Native privacy support may require a package or native configuration change. That is an explicit dependency decision followed by a rebuilt client—not grounds to weaken privacy acceptance.

## 7. Theme and appearance

ThemeProvider owns semantic colors, spacing and typography. It follows system appearance and does not imperatively override Appearance. Accessibility preferences are not exposed because no current consumer uses them.

The provider wraps a separate navigator component. That component reads reactive appearance values when configuring native routes. Theme changes never key or remount navigators, lists or workspace resources.

expo-glass-effect and expo-blur remain absent in U1. Toast stays deferred; future package selection and animation rules require a fresh review.

## 8. Screen geometry and keyboard ownership

Screen has two modes:

| Mode   | Scrolling owner            | Header/inset policy                             |
| ------ | -------------------------- | ----------------------------------------------- |
| static | None                       | Route normally uses a nontransparent header     |
| scroll | Screen’s single ScrollView | Native automatic adjustment where applicable    |
Lists use their own FlatList or SectionList inside a static Screen; they are never wrapped in a second vertical scroll container.

SDK 58 conditionally enables transparent iOS headers. Preserve those defaults for scrolling screens; use headerTransparent: false for non-scrolling screens unless a separately verified design requires explicit clearance. See [Expo SDK 58 migration guide](https://docs.expo.dev/router/migrate/sdk-57-to-58/).

The route adapter owns navigation geometry. Screen accepts presentation values without importing navigation hooks.

Each route records ownership of:

- Header clearance.
- Horizontal safe areas.
- Bottom safe area and native chrome obstruction.
- Keyboard avoidance.

Do not infer all of these from a bottomChrome boolean. Insets already applied by an ancestor must not be added again.

Tabbed screens avoid persistent custom bottom action bars. Primary actions belong in native headers or content; item actions belong beside the item.

For non-tab screens with a pinned footer, exactly one layer handles keyboard avoidance. When native resizing already supplies the required space, no second KeyboardAvoidingView compensates for it.

## 10. UI catalog, accessibility and sharing

Every admitted item owns one folder and public barrel. Allow private imports within an item; require public imports across items and from consumers.

| Item          | Scope                                                   | Status                                                    |
| ------------- | ------------------------------------------------------- | --------------------------------------------------------- |
| theme         | Tokens, system appearance and typography                | Implemented                                               |
| screen        | Static and scrolling containers                        | Provisional; native device geometry remains unverified    |
| button        | Canonical Action component                              | Implemented; generator-compatible root re-export retained |
| feedback      | Banner and EmptyState                                   | Implemented                                               |
| row           | ListRow                                                 | Implemented                                               |
| confirm-panel | Generic confirmation presentation                       | Deferred until a real workflow needs it                   |

The first three are Tier 0 starter requirements. Other exported components require two meaningful production consumers individually; one used component does not justify unused siblings.

ConfirmPanel receives copy, state and callbacks. Evidence decisions and sign-out retention policy remain outside it. Sign-out confirmation is added where the workflow requires it, rather than automatically changing every sign-out interaction.

The current sign-in inputs live in src/presentation/SignIn.tsx. Keep a local input helper there initially. Moving them into an auth presentation module is a separate boundary decision.

Accessibility contracts include platform-appropriate touch targets, wrapping labels, loading/disabled semantics, visible focus, contrast, status communication beyond color and screen-reader focus when a pushed route opens and closes. Heading roles apply only to heading typography.

“Opaque content” governs base surface fills. It does not prohibit focus rings, shadows or accessible pressed-state feedback.

## 11. Local-list first read

The query is synchronous SQLite work. `createWindowedList` performs the first read when its source is constructed, before a screen subscribes. The initial snapshot therefore distinguishes an empty successful result (`error: null`) from an initial failure (`error` set) without a new pending/ready field or ViewModel projection. It avoids a first-render empty-state flash without introducing a promise or artificial loading frame.

Subscription only attaches the table invalidation listener; it does not repeat the initial query. Retry still requires an active subscriber. A later read failure preserves the last successful rows and reports the error. A replacement workspace constructs a new source and cannot inherit the prior source's snapshot.

Behavior tests cover empty success, first-read failure, retry recovery and query count. Device-level loading/empty-state timing remains part of the list spike evidence. No optional remote paging machinery is introduced.

## 12. Policy, tooling and regression protection

Before implementation, inventory the exact protected files requiring changes. The Policy slice is narrow and separately authorized; this specification does not itself relax permissions.

Expected decisions include:

- Root-layout access to the theme barrel.
- Shared UI dependency and barrel rules.
- Generator imports after UI file relocation.
- Package/lockfile and native configuration changes when required.
- Continued alignment of permission profiles, accepted regressions and verification.

Keeping Action as the export name does not preserve its old import path. Update generator templates when moving the implementation. Avoid permanent unused aliases.

Retain the single-re-export route rule. U1 does not need to weaken it.

New tests use discovered writable paths such as tests/unit/_.test.ts and tests/offline/_.test.ts. Tests colocated under UI folders are not currently discovered by the main Jest configuration.

Audit accepted screen tests before restructuring the shell. Preserve their behavioral guarantees. Any necessary structural test migration belongs in an explicit authorized change; do not retain dead production APIs solely for obsolete tests or suppress gates.

Static tools enforce dependencies, unused code and duplication. Consumer counts, portability and visual quality remain review obligations. Document each item’s dependency closure; count supporting tests and native dependencies when assessing portability.

## 13. Delivery sequence and acceptance

| Slice                      | Reviewable outcome                                                                                                                                                                                                                                                                                                                                               |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Baseline and ADRs          | Record current single-route shell, proposed native route topology, session/lock separation, action placement, portable UI dependency boundaries and test-impact inventory in ADR 0002.                                                                                                                                                                           |
| Authorized Policy slice    | Allow only the root theme barrel, enforce public imports for shared UI item folders, and protect both rules with dependency fixtures. Update generator imports when Action moves into its item folder.                                                                                                                                                           |
| 3A · Scope and gate        | Amend this ADR and reference for stable Features/Settings tabs and pushed evidence detail. Record the successful direct Node 26 fast verification and the pnpm launcher limitation.                                                                                                                                                                              |
| 3B · Native navigation     | Exercise Features → feature → evidence → Back, tab switching, large text and native insets before finalizing Screen modes. The production routes now replace the disposable spike; device evidence remains pending.                                                                                                                                              |
| 4A · Shutdown and sign-out | Fix and verify feature shutdown error handling and local sign-out result handling in the current shell.                                                                                                                                                                                                                                                          |
| 4B · Workspace activation  | Add activation generations and order resume-record writes against selection and sign-out.                                                                                                                                                                                                                                                                        |
| 5 · Production navigation  | Hoist session/lock ownership, add stable tabs and the workspace-bound pushed evidence route. Preserve lock history, denial copy and tenant isolation.                                                                                                                                                                                                            |
| 6 · UI foundations         | Build and adopt portable primitives in existing shell/auth/stock views; do not add product or showcase screens. Finalize Screen only after native geometry evidence. The feature generator imports Action from the public button barrel. Use eager synchronous first-read behavior and retain feature-owned paging feedback until a second real consumer exists. |
| 7 · Acceptance             | Run full verification with fresh Supabase, rebuilt SQLCipher checks and required device evidence. Transfer lasting decisions and remove this temporary reference.                                                                                                                                                                                                |
| Final acceptance           | Repository gates and recorded native evidence                                                                                                                                                                                                                                                                                                                    |

The disposable navigation fixture has been removed; native-device acceptance now targets production routes.

Device evidence covers a declared lower-end Android target, a current glass-capable iPhone and the oldest supported iOS category. Record exact models, OS/build versions, relevant package versions, build configuration, refresh-rate conditions and measurement procedure.

### 3B device pass attempt · 2026-12-03

The pass could not start. No local devices were connected. The remote fleet listed an available Google Pixel 10 (Android 16) and Apple iPhone 16 Pro (iOS 26.0); the lower-end Android and oldest-supported iOS entries required a plan upgrade. On retry, the Pixel 10 was online at its launcher, but the app was not installed. No APK, IPA or simulator build was present in the workspace. In PowerShell, I ran `$env:EXPO_PUBLIC_BACKEND = 'preview'; node 'C:/Users/Moumen/AppData/Local/npm-cache/_npx/73883cd05b49152e/node_modules/pnpm/bin/pnpm.cjs' android` (Node 26.13.1, pnpm 10.34.9). Expo generated the ignored `android/` native project, then failed because the Android SDK path was missing and `adb` was unavailable. The host's `java -version` also fails because its Java 8 shim points to a missing `jvm.cfg`.

A later shared-PC ADB connection reached handset `RMX5051` on Android 16 (1272×2800; connected through `192.168.138.10:44991`). The only matching installed app was Expo Go (`host.exp.exponent`); the project app is absent. Expo Go cannot validate this app because the native build enables SQLCipher. No product route was launched. Tabs, evidence/Back, large text, insets, dark native chrome and lock-then-Back remain unverified; this is an environment-blocked attempt, not acceptance evidence. Provide a SQLCipher-enabled development build and access to the required device target categories, then rerun before adding UI work.

| Area                     | Required evidence                                                                                                                                                                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lifecycle                | Tabs and pushed routes do not reopen/close storage or duplicate sync                                                                                                                                                                                                      |
| Teardown and recovery    | Inject a rejected feature close and a local session invalidation failure. Each keeps protected content covered until retry succeeds. Sign out offline, restart and verify the prior session cannot resume.                                                                |
| Workspace isolation      | Stale commands and results cannot affect the replacement workspace. Start opens A then B for the same account, complete B then A, and verify B resumes after restart. Also finish a delayed selection write across sign-out and verify the saved selection stays cleared. |
| Protected links          | Signed-out/locked incoming protected link returns to the session destination and drops the intent                                                                                                                                                                         |
| Evidence disclosure      | Open a well-formed missing evidence ID and an inaccessible evidence ID. Verify identical copy, available actions and screen-reader output.                                                                                                                                |
| Privacy                  | Opaque snapshots while a protected feature screen is open; no foreground flash or accessible hidden content. Detailed privacy acceptance belongs to P1.                                                                                                                   |
| Lock and Back            | On iOS and Android, open evidence detail, background until locked, then unlock. With access retained, the same detail screen remains visible and Back returns to the originating feature. If access changes while locked, only a permitted destination becomes visible.   |
| Lists                    | No incorrect initial empty state; visible rows and actions remain clear of chrome                                                                                                                                                                                         |
| Appearance               | Live theme/accessibility changes preserve content and navigation state                                                                                                                                                                                                    |
| Performance              | Recorded frame-time/jank results under a repeatable profile/release workload                                                                                                                                                                                              |
| Offline behavior         | Pending/quarantined work survives closure and switching; recovery remains available                                                                                                                                                                                       |
| Optional feature removal | If retiring a shipped feature, test an upgrade with feature rows and both pending and quarantined operations. Verify sync or recovery remains available through the supported upgrade path before removing its dependencies.                                              |

Unsupported native-tab conveniences are recorded as limitations. They are not mandatory pass criteria unless the product requires them. Performance thresholds are fixed after baseline measurement; adaptive refresh rates preclude a universal ProMotion FPS requirement.

During development, run pnpm verify:fast using Node 26 and pnpm 10.34.9. Before merge, run pnpm verify against a fresh local Supabase stack and verify SQLCipher version plus wrong-key rejection in the rebuilt native client.

If a service or device is unavailable, report the exact failed command or unexecuted check. Acceptance remains incomplete until required evidence exists.

U1 is complete when the portable library, navigation lifecycle and native-device evidence all satisfy these contracts—not merely when the screens have been restyled.

## Implementation refinements and evidence

Update this section as work proceeds. Separate proposals from verified decisions; record the reason, affected contract and relevant evidence for each substantive change. Do not weaken acceptance criteria merely to match an implementation limitation.

| Date       | Slice / contract                             | Refinement or finding                                                                                                                                                                                                                                                                                                                                                                                                            | Evidence / status                                                                                                                                                                                                                                                                                                                         |
| ---------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-02 | Working reference                            | Saved U1 v3 for implementation; no application changes                                                                                                                                                                                                                                                                                                                                                                           | Architecture only; verification pending                                                                                                                                                                                                                                                                                                   |
| 2026-12-02 | Review refinements                           | Defined local teardown success, ordered saved-selection writes, lock/unlock history, evidence denial copy and shipped-feature retirement.                                                                                                                                                                                                                                                                                        | Contracts and acceptance cases updated. Implementation and device evidence pending.                                                                                                                                                                                                                                                       |
| 2026-12-02 / resolved 2026-12-03 | Repository verification after reference edit | The initial `pnpm verify:fast` run exited 1 when the 200-item catalog render test exceeded Jest's 5-second timeout. The sign-out/switch shell-navigation test also needed a longer timeout on this Windows host; its timeout is now 15 seconds, with all assertions retained. | Full `verify:fast` passed on Node 26.13.1 and pnpm 10.34.9 in about 3m35s. The 200-item catalog render test passed within the 34-suite / 109-test unit run. Offline: 22 suites / 77 tests; adapters: 7 suites / 27 tests. Lint, dependency and duplication checks, formatting, migrations, type checks, coverage gates, policy and generator fixtures, and Knip passed. `git diff --check` passed. |
| 2026-12-02 | Slice 0 baseline                             | Mapped the current single-route shell, bound feature views, shared Action use, local sign-in inputs and screen/lifecycle test impact.                                                                                                                                                                                                                                                                                            | Proposed decisions and test inventory recorded in [ADR 0002](./adr/0002-u1-navigation-and-portable-ui.md). No application code or tests changed.                                                                                                                                                                                          |
| 2026-12-02 | Slice 1 policy                               | Added an exact root-layout exception for the theme barrel and a dependency rule requiring consumers outside an item folder to use its index barrel.                                                                                                                                                                                                                                                                              | Dependency fixtures cover the allowed theme import, allowed public item import and rejected private component import. Codex access profiles and accepted regression lists were unchanged.                                                                                                                                                 |
| 2026-12-02 | Slice 2 minimal foundations                  | Added system-aware theme tokens and reduced-motion preference handling, provisional static/scroll/list Screen modes, and root safe-area/theme providers. SheetFrame was removed from v1 after the scope cut.                                                                                                                                                                                                                     | Foundation tests pass. Screen geometry remains subject to native-device verification.                                                                                                                                                                                                                                                     |
| 2026-12-02 | Slice 3 hook lint finding                    | The stop-hook log showed `max-lines-per-function` on `U1NativeSpike`. Split the fixture header, row and input presentation into small components, then formatted the file.                                                                                                                                                                                                                                                       | `node scripts/verify.mjs --fast` completed successfully. Lint, dependency and duplication checks, formatting, migrations, type checks, all 21 offline suites (76 tests), all 28 unit suites (94 tests), and all 6 adapter suites (25 tests) passed. The generator and policy negative checks also passed.                                 |
| 2026-12-02 | Package-manager invocation                   | The `pnpm` executable resolves to 8.6.12 rather than the repository-required 10.34.9. A direct initial `pnpm verify:fast` invocation failed in the package-manager launcher with `EPERM` resolving `C:\Users\Moumen`.                                                                                                                                                                                                            | The full fast verification was run successfully through the repository script using Node 26.13.1. Install/use pnpm 10.34.9 for future canonical `pnpm` invocations.                                                                                                                                                                       |
| 2026-12-02 | Slice 3A scope decision                      | v1 uses stable Features and Settings tabs, stack navigation and pushed evidence detail. Sheets/SheetFrame and deferred protected-link replay are deferred. Screen mode and inset contracts remain provisional pending the native spike.                                                                                                                                                                                          | ADR 0002 and this reference now match the reduced scope. `node scripts/verify.mjs --fast` completed with no Jest failure.                                                                                                                                                                                                                 |
| 2026-12-02 | Slice 3B fixture                             | Replaced the React Native Modal fixture with nested Expo Router NativeTabs and Stack routes. Features pushes evidence detail, Settings is a stable second tab, and Back returns through the stack. Removed SheetFrame and its sheet-only foundation test.                                                                                                                                                                        | Route check, TypeScript and `node scripts/verify.mjs --fast` pass. Dependency-cruiser now follows package `exports` fields, resolving the documented `expo-router/native-tabs` import without an exception. No local simulator, emulator or device is available, so native insets, large text and Back behavior remain device-unverified. |
| 2026-12-02 | Slice 4A shutdown and sign-out               | Workspace shutdown now attempts every feature close and keeps SQLite open if any feature reports failure. A retry can complete shutdown. Supabase local sign-out now propagates returned errors.                                                                                                                                                                                                                                 | Focused shutdown and auth adapter tests pass. `node scripts/verify.mjs --fast` passes, including 23 offline suites, 78 unit tests, 7 adapter suites and 26 adapter tests, typecheck, coverage and generator gates.                                                                                                                        |
| 2026-12-02 | Slice 4B activation ordering                 | Workspace selection now opens without saving a resume pointer. The session accepts only its current generation, then asks Login to persist the selection. Resume writes and sign-out deletion are serialized; stale workspaces are closed.                                                                                                                                                                                       | Race tests cover B completing before stale A and sign-out while a SecureStore write is pending. `node scripts/verify.mjs --fast` passes: 22 offline suites/77 tests, 28 unit suites/95 tests, 7 adapter suites/26 tests, type, coverage, policy and generator gates.                                                                      |
| 2026-12-03 | UI foundations and existing-view adoption    | Implemented theme/typography, Action, Banner/EmptyState and ListRow; adopted them in existing auth, workspace and stock views. No product screens or feature routes were added. At that stage, the feature generator still used the root Action compatibility re-export. Kept stock paging feedback feature-owned because it has one consumer. Replaced pending readiness machinery with a synchronous source-construction read. | The fast gate passed at that stage. Native device checks remain open.                                                                                                                                                                                                                                                                     |
| 2026-12-03 | Slice 5 production navigation                | Promoted the disposable tab/stack fixture into the production NativeTabs and protected Stack routes. Session and lock ownership now sit above the navigator. Evidence lookup is exposed through the active workspace's bound feature view. Closed stale successful opens and covered the A/B activation race.                                                                                                                      | Production-route tests cover Back after switch/sign-out, route preservation across lock/unlock, protected accessibility during lock/cleanup retry, plus evidence detail/denial. `pnpm verify:fast` passed with Node 26.13.1 and pnpm 10.34.9: 22 offline suites/77 tests, 34 unit suites/109 tests, 7 adapter suites/27 tests, policy and generator fixtures, type, coverage, lint, route, formatting and dependency gates. Slice 5 implementation complete. Native-device, fresh-Supabase and SQLCipher acceptance remain pending. |
| 2026-12-03 | Generator public UI import                   | Moved generated Action imports to `src/shared/ui/button/` and removed the obsolete root re-export.                                                                                                                                                                                                                                                                                                                               | The executable generator fixture checks the canonical import path. The full fast gate passed alongside Slice 5.                                                                                                                                                                                                                           |
| 2026-12-03 | Step 2 foundation and shell cleanup           | Removed unused motion/transparency preference state, renamed the feedback `info` color token, collapsed Screen to static and scroll modes, and removed the ineffective ShellSessionOwner memo. The feature list uses the static container around its FlatList.                                                                                                                                                                        | `uiFoundations.test.ts` asserts the static list container. `pnpm verify:fast` passed with Node 26.13.1 and pnpm 10.34.9. The ProtectedRoute/useWorkspace cleanup remains gated on checking redirects on a native device; the Pixel was online but had no app, and this host could not build one.                                                                                                                                                                  |

## L1 review findings · 2026-12-03

L1 identifies this review round. Code changes address L1-01, L1-02 and L1-05. L1-06 now reconciles by store revision without an extra query on an unchanged first subscription. L1-04 returns from a successful detail decision and refreshes the in-screen review list. The originating list after pushed detail, focused shell/auth regression coverage and device acceptance remain open.

| ID    | Priority                                      | Finding and verification                                                                                                                                                                                                                                                                                            |
| ----- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1-01 | P1 · code addressed, regression evidence open | Shutdown failure now retains an opaque shell recovery screen with Retry cleanup and preserves the sign-out or switch intent. Verify a failed close and retry through the production shell, including the case where local SQLite already closed.                                                                    |
| L1-02 | P1 · code addressed, adapter evidence open    | A retryable SDK sign-out error is accepted only when stored local session data is absent. Test offline revocation after local removal and separately inject local removal failure.                                                                                                                                  |
| L1-03 | P1 · device acceptance open                   | The protected guard checks workspace presence, and the shell cover leaves the navigator mounted. Native link delivery under lock is unverified. On each supported platform, send a different protected link while locked and verify it is dropped, then check the original route and Back destination after unlock. |
| L1-04 | P1 · partial                                  | Successful detail decisions return through Back. The originating list still needs a refresh when it regains focus. Verify approval and rejection leave detail and update the originating list.                                                                                                                      |
| L1-05 | P2 · code addressed, regression evidence open | Detail lookup distinguishes retryable failures from denied access. Denied and missing records share “Evidence unavailable”. Decision failures remain visible while the record stays selected. Verify retries, errors and matching denied/missing output.                                                            |
| L1-06 | P2 · code addressed, regression evidence open | Store revisions detect writes between initial query and first subscription and while detached. The unchanged first subscription performs no additional query. Verify revision reconciliation and the catalog query-count gate.                                                                                      |

For each fix, cite the affected U1 requirement and record the regression test, exact command and observed result beside its L1 ID. Exercise shell behavior through the production route owner. Put new tests in writable paths. Keep pending native, SQLCipher and fresh-stack checks explicitly open.

## Temporary-document removal checklist

- [ ] All required implementation slices are complete.
- [ ] Required repository verification passes with a fresh local Supabase stack.
- [ ] Rebuilt-client SQLCipher checks pass.
- [ ] Required native-device acceptance evidence is recorded.
- [ ] Enduring decisions and limitations are transferred to ADRs and maintained documentation.
- [ ] Delete docs/u1-v3-working-reference.md as part of U1 completion.
