import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const root = resolve('.'), dir = mkdtempSync(join(tmpdir(), 'expo-migrations-'));
const ledger = JSON.parse(readFileSync('scripts/migrations.lock.json', 'utf8'));
const fixtureEnv = { ...process.env };
delete fixtureEnv.MIGRATION_BASE;
function check(ok = true, env = fixtureEnv) {
  const result = spawnSync(process.execPath, [join(root, 'scripts/migrations.mjs')], { cwd: dir, env, encoding: 'utf8' });
  assert.equal(result.status === 0, ok, result.stdout + result.stderr);
}
try {
  for (const path of ['scripts/migrations.lock.json', ...Object.keys(ledger)]) {
    mkdirSync(dirname(join(dir, path)), { recursive: true }); copyFileSync(path, join(dir, path));
  }
  check();
  const path = Object.keys(ledger)[0], original = readFileSync(join(dir, path));
  writeFileSync(join(dir, path), '-- modified'); check(false);
  rmSync(join(dir, path)); check(false); writeFileSync(join(dir, path), original);
  const added = join(dir, 'drizzle/9999_new.sql'); writeFileSync(added, 'select 1;'); check();
  const env = { ...fixtureEnv, GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.org', GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.org' };
  const git = args => execFileSync('git', args, { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git(['init']); git(['add', '.']); git(['commit', '-m', 'Fixture baseline']);
  const base = git(['rev-parse', 'HEAD']).trim(); check(true, { ...env, MIGRATION_BASE: base });
  writeFileSync(added, 'select 2;'); check(false, { ...env, MIGRATION_BASE: base });
  console.log('Migration gates reject edits/deletions and protect newly committed history.');
} finally { rmSync(dir, { recursive: true, force: true }); }
