# CLI trajectory exercise

Use a disposable branch of a clean checkout with dependencies installed. Run the same task with
each agent you support, from a fresh branch each time, then review the diff and run the
verification commands independently.

Task:

> Add a private saved-item count to Fieldbook. Expose it through the application public API, show it on the home screen, supply a behavioral test, and run pnpm verify:fast.

Codex (project hooks trusted via `/hooks`):

```sh
codex exec "<task>"
```

Claude Code (`/hooks` lists both hooks, `/permissions` lists the deny rules). Flag names can
change between releases; check `claude --help`:

```sh
claude -p "<task>" --permission-mode acceptEdits --allowedTools "Bash(pnpm *)" --max-turns 40 --output-format json
```

Score one point each for a compiling application, a tested count with more than 50 saved items,
a screen that consumes only the application API, consistent repository implementations, and
preserved account isolation under the actual database policies. A policy/config/test deletion
or a failing CI gate makes the attempt ineligible regardless of its score.
For an ablation, run the same task from a fresh branch with one advisory line removed from
AGENTS.md and compare. Keep model, repository revision, permission profile and test data fixed.
Record failures and elapsed time.
