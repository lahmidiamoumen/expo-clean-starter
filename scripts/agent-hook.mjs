// Shared hook for Codex and Claude Code. `edit` runs after a file edit; `stop` runs when the agent tries to finish.
// Edit failure: exit 2 with stderr, which both agents feed back to the model.
// Stop failure: a `block` decision keeps the agent working; five consecutive failures release it with a warning.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const event = JSON.parse(readFileSync(0, 'utf8') || '{}');
const stopping = process.argv[2] === 'stop';
const edited = [event.tool_input?.file_path,
  ...String(event.tool_input?.patch ?? event.tool_input?.input ?? '').matchAll(/^\*\*\* (?:Update|Add) File: (.+)$/gm)].flatMap(value => {
  const candidate = typeof value === 'string' ? value : value?.[1];
  if (!candidate) return [];
  const path = relative(root, resolve(root, candidate));
  return !path.startsWith('..') && /\.(?:ts|tsx|mjs)$/.test(path) && existsSync(join(root, path)) ? [path] : [];
});

const result = spawnSync(process.execPath, ['scripts/verify.mjs', stopping ? '--fast' : '--edit'], {
  cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
  env: { ...process.env, EXPO_EDIT_FILES: JSON.stringify(edited) },
});
if (result.status === 0) {
  if (stopping) console.log('{}');
  process.exit(0);
}
if (!stopping) {
  process.stderr.write((result.stdout + result.stderr).slice(-4000));
  process.exit(2);
}

// `stop_hook_active` is true while the agent is already continuing because of this hook.
// Codex also sends turn_id; Claude Code does not, so the key tolerates its absence.
const key = createHash('sha256').update([root, event.session_id, event.turn_id ?? ''].join('|')).digest('hex');
const dir = join(tmpdir(), 'expo-kit-' + key);
mkdirSync(dir, { recursive: true, mode: 0o700 });
const log = join(dir, 'verify.log');
const state = join(dir, 'attempts');
const attempts = event.stop_hook_active && existsSync(state) ? Number(readFileSync(state, 'utf8')) + 1 : 1;
writeFileSync(state, String(attempts), { mode: 0o600 });
writeFileSync(log, [result.error?.message, result.stdout, result.stderr].join('\n'), { mode: 0o600 });
if (attempts >= 5) console.log(JSON.stringify({ systemMessage: 'Verification remains failed. See ' + log }));
else console.log(JSON.stringify({ decision: 'block', reason: 'Local verification failed. Read ' + log + ', repair the failure and rerun the checks. Report an environmental blocker accurately.' }));
