import { readFileSync, existsSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const lockPath = 'scripts/migrations.lock.json';
const ledger = JSON.parse(readFileSync(lockPath, 'utf8'));
const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex');
for (const [path, hash] of Object.entries(ledger)) {
  if (!existsSync(path) || digest(path) !== hash) {
    throw new Error('Applied migration changed or disappeared: ' + path);
  }
}
if (process.argv.includes('--update')) {
  const walk = directory => readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = directory + '/' + entry.name;
    return entry.isDirectory() ? walk(path) : [path];
  });
  const candidates = [...walk('drizzle'), ...walk('supabase/migrations')]
    .filter(path => path.endsWith('.sql') || path.endsWith('_snapshot.json')).sort();
  for (const path of candidates) if (!(path in ledger)) ledger[path] = digest(path);
  writeFileSync(lockPath, JSON.stringify(ledger, null, 2) + '\n');
  console.log('Added new migrations to the immutable baseline.');
}
const base = process.env.MIGRATION_BASE;
if (base && !/^0+$/.test(base)) {
  if (!/^[a-f0-9]{40}$/.test(base)) throw new Error('MIGRATION_BASE must be a commit SHA.');
  const files = execFileSync('git', ['ls-tree', '-r', '--name-only', base, '--', 'drizzle', 'supabase/migrations'], { encoding: 'utf8' }).trim().split('\n');
  for (const path of files.filter(p => p.endsWith('.sql') || p.endsWith('_snapshot.json'))) {
    const original = execFileSync('git', ['show', base + ':' + path]);
    if (!existsSync(path) || !original.equals(readFileSync(path))) throw new Error('Base migration is immutable: ' + path);
  }
}
console.log('Applied migration history is unchanged.');
