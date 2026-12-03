# ADR 0002: U1 navigation and portable UI

**Status:** Proposed

## Context

The current app has a single file-based route, `app/index.tsx`, that re-exports `HomeScreen`. The root layout provides the application-wide `Access` instance. `HomeScreen` owns sign-in, membership selection, lock presentation and the workspace screen. `WorkspaceScreen` selects a bound feature view and presents diagnostics, sync, workspace switch and sign-out actions.

Feature runtimes are bound when `openWorkspace` opens tenant-scoped resources. Each runtime exposes a bound `View`, synchronization and close operations. The stock registration constructs its repository, sync engine and `StockScreen` in the composition root. The current stock example changes between adjustments, catalog and evidence review with local screen state.

The shared UI now has a themed `Action`, semantic typography and theme tokens, feedback components, and a reusable list row. Existing shell, auth and stock views consume these primitives; this slice adds no new product screen. The root `src/shared/ui/Action.tsx` re-export remains as a compatibility path for the feature generator. Sign-in inputs stay local. The stock evidence detail remains local screen state until the navigation migration.

## Decisions proposed for U1

- Replace the single HomeScreen entry with stable Expo Router tabs for Features and Settings, a stack for feature navigation, and a pushed full-screen evidence detail route.
- Keep application access and session coordination above protected navigation. Bind repositories, sync and feature views per workspace through the composition root.
- Keep navigation routes thin. Route adapters validate identifiers and call already-bound feature application contracts. Route parameters never choose a tenant or database.
- Keep temporary device-lock presentation separate from route membership so locking does not discard the current route history. Workspace exit performs ordered teardown and clears protected navigation state only after local shutdown succeeds.
- Give workspace selection attempts generations. Opened resources are not resumable until the current session owner accepts them. Serialize accepted resume-record writes with sign-out deletion so a delayed SecureStore operation cannot restore a retired selection.
- Keep theme as the initial portable foundation. Treat Screen modes as provisional until the native navigation spike validates header and inset behavior. Remove SheetFrame from v1 because the evidence flow is covered by a pushed screen and has no second sheet consumer.
- The spike uses the actual NativeTabs and Stack composition and covers Features → feature list → evidence detail → Back, tab switching, large text and native insets.
- Keep `Action` as the canonical button API and implementation under `src/shared/ui/button/`; retain the root re-export while the unchanged feature generator still emits that import path. Remove the adapter only in a separately authorized generator/policy slice.
- Add portable UI primitives only when they have real consumers. Current components are adopted by existing shell/auth/stock views; do not create showcase or product screens to manufacture consumers. Defer unused row variants and ConfirmPanel until workflows need them.
- Keep the sign-in input helper local to `src/presentation/SignIn.tsx` initially. Moving it to a shared UI item requires a separate boundary decision.
- Defer toast. Do not add a toast package or animation contract in U1.
- Do not add deferred deep-link intent storage in v1. A protected incoming link while signed out or locked returns to the session destination and drops the intent. Add replay when a concrete push-notification flow requires it.
- Keep feature-owned presentation behind each module's `ui.ts`. Shared UI imports no feature, and shared primitives do not depend on Expo Router.
- Permit `app/_layout.tsx` to import the shared theme item through `src/shared/ui/theme/index.ts`. Require consumers outside a shared UI item folder to import that item's `index.ts`.
- If the feature generator import is ever moved, update its executable fixture in the separately authorized policy slice. The compatibility adapter currently keeps the generator contract intact.

## Action placement

- Features and Settings use native tab destinations. Workspace selection, sync and diagnostics remain available from the shell.
- Feature-primary actions belong in native headers or screen content. Item-specific actions stay beside their item.
- Tabbed screens do not gain persistent custom bottom action bars.
- Evidence detail is a normal pushed route. Its Back action returns to the prior feature state. Locking preserves the route history, while workspace switching clears protected history after teardown.

## Test impact inventory

Preserve and extend the existing executable behavior tests:

| Contract                                                                                  | Existing coverage                                                                                                                  |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in failures, saved-workspace recovery, workspace selection, sign-out and diagnostics | `tests/unit/screens.test.ts`, `tests/unit/workspaceLifecycle.test.ts`                                                              |
| Workspace open, close, scheduler stop and database teardown                               | `tests/unit/openWorkspace.test.ts`, `tests/unit/workspaceLock.test.ts`, `tests/unit/workspaceRevocation.test.ts`                   |
| Device unlock                                                                             | `tests/unit/deviceUnlock.test.ts`, `tests/unit/screens.test.ts`                                                                    |
| Stock actions, local list state and view-model behavior                                   | `tests/unit/stockViewModel.test.ts`, `tests/unit/stockMvi.test.ts`, `tests/offline/stock.test.ts`                                  |
| Evidence review authorization and decisions                                               | `tests/unit/evidenceReview.test.ts`, `tests/offline/evidenceAuthorization.test.ts`, `tests/offline/evidenceReviewContract.test.ts` |
| File-based route constraints                                                              | `scripts/routes.mjs`, enforced by `pnpm verify:fast`                                                                               |

Add route, lock-history and transition-failure cases in the established writable test directories. Native tab geometry, header defaults, list insets, accessibility focus and app-switcher privacy require device evidence.

## Consequences

The current shell's feature selection, diagnostic entry and action placement must be migrated without changing their workflows. The native spike remains disposable verification infrastructure. Toast, sheets and deferred-link replay remain out of v1. Sign-in inputs stay local initially, with any shared input item requiring a separate boundary decision. Route and session migration require explicit lifecycle tests in addition to the portable component checks.
