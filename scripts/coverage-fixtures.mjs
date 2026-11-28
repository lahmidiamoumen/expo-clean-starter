import { mkdtempSync, cpSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
const root = resolve('.'), dir = mkdtempSync(join(tmpdir(), 'expo-coverage-'));
function check(ok) {
  const result = spawnSync(process.execPath, [join(root, 'scripts/module-coverage.mjs')], { cwd: dir, encoding: 'utf8' });
  assert.equal(result.status === 0, ok, result.stdout + result.stderr);
}
try {
  mkdirSync(join(dir, 'src'), { recursive: true }); cpSync('src/modules', join(dir, 'src/modules'), { recursive: true });
  for (const path of ['coverage/coverage-final.json', 'coverage/offline/coverage-final.json', 'coverage/adapters/coverage-final.json']) {
    const entries = JSON.parse(readFileSync(path, 'utf8'));
    const mapped = Object.fromEntries(Object.entries(entries).map(([key, value]) => [key.replace(root, dir), value]));
    mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), JSON.stringify(mapped));
  }
  check(true);
  const path = join(dir, 'src/modules/probe/application/work.ts'); mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, 'export function work() { return 1; }'); check(false);
  writeFileSync(path, 'export interface Contract { id: string }'); check(true);
  console.log('Coverage gate rejects uncovered new modules and accepts type-only contracts.');
} finally { rmSync(dir, { recursive: true, force: true }); }
