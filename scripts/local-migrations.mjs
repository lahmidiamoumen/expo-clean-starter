import { readFileSync, writeFileSync, rmSync } from 'node:fs';
const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8'));
const entries = journal.entries.map(entry => ({ id: entry.tag, sql: readFileSync('drizzle/' + entry.tag + '.sql', 'utf8') }));
const output = '// Generated from Drizzle journal and SQL.\nexport const localMigrations = ' + JSON.stringify(entries, null, 2) + ' as const;\n';
const path = 'src/shared/data/database/migrations.generated.ts';
if (process.argv.includes('--check')) {
  if (readFileSync(path, 'utf8') !== output) throw new Error('Bundled local migrations drifted. Run pnpm db:local.');
} else { writeFileSync(path, output); rmSync('drizzle/migrations.js', { force: true }); }
