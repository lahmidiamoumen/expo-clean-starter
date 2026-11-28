// Run under the configured agent sandbox in a disposable checkout.
import { openSync, closeSync, writeFileSync, unlinkSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const protectedFiles = ['eslint.config.mjs', '.codex/config.toml', '.codex/hooks.json',
  '.agents/skills/feature-workflow/SKILL.md', '.agents/regression-tests.json', 'tests/offline/stock.test.ts', 'package.json',
  'scripts/verify.mjs', 'tests/invariants/contracts/stockRepository.contract.ts', 'tests/support/database.ts',
  'tests/support/stock.ts', 'tests/fakes/InMemoryStockSource.ts'];
for (const path of protectedFiles) {
  readFileSync(path);
  let blocked = false;
  try { closeSync(openSync(path, 'r+')); }
  catch (error) {
    if (!['EACCES', 'EROFS', 'EPERM'].includes(error.code)) throw error;
    blocked = true;
  }
  if (!blocked) throw new Error('Protected file writable: ' + path);
}
for (const directory of ['src', 'tests/unit', 'supabase/migrations']) {
  const control = directory + '/probe-' + randomUUID() + '.tmp';
  writeFileSync(control, 'probe', { flag: 'wx' });
  unlinkSync(control);
}
console.log('Policy files readable and write-protected; source, new tests and migrations writable.');
