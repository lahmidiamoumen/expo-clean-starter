import { readFileSync, writeFileSync } from 'node:fs';
import { generateSQLiteDrizzleJson, generateSQLiteMigration, type DrizzleSQLiteSnapshotJSON } from 'drizzle-kit/api';

export interface ColumnRename { table: string; from: string; to: string }
export async function generateLocalMigration(schema: Record<string, unknown>, renames: ColumnRename[], check: boolean) {
  const journalPath = 'drizzle/meta/_journal.json';
  const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as {
    version: string; dialect: string; entries: { idx: number; version: string; when: number; tag: string; breakpoints: boolean }[];
  };
  const last = journal.entries.at(-1);
  if (!last) throw new Error('The baseline migration journal is missing.');
  const previous = JSON.parse(readFileSync('drizzle/meta/' + String(last.idx).padStart(4, '0') + '_snapshot.json', 'utf8')) as DrizzleSQLiteSnapshotJSON;
  const adjusted = structuredClone(previous);
  const renameSQL: string[] = [];
  for (const rename of renames) {
    const table = adjusted.tables[rename.table], column = table?.columns[rename.from];
    if (!table || !column || table.columns[rename.to]) throw new Error('Invalid rename: ' + JSON.stringify(rename));
    table.columns = Object.fromEntries(Object.entries(table.columns).filter(([name]) => name !== rename.from));
    table.columns[rename.to] = { ...column, name: rename.to };
    renameSQL.push('ALTER TABLE "' + rename.table + '" RENAME COLUMN "' + rename.from + '" TO "' + rename.to + '";');
  }
  const next = await generateSQLiteDrizzleJson(schema, previous.id);
  const statements = [...renameSQL, ...await generateSQLiteMigration(adjusted, next)];
  if (statements.length === 0) return;
  if (check) throw new Error('Drizzle schema and migration snapshots differ. Run pnpm entity:generate.');
  const idx = last.idx + 1, number = String(idx).padStart(4, '0'), tag = number + '_entity';
  const when = Math.max(Date.now(), last.when + 1);
  writeFileSync('drizzle/' + tag + '.sql', statements.join('\n--> statement-breakpoint\n') + '\n', { flag: 'wx' });
  writeFileSync('drizzle/meta/' + number + '_snapshot.json', JSON.stringify(next, null, 2), { flag: 'wx' });
  journal.entries.push({ idx, version: '6', when, tag, breakpoints: true });
  writeFileSync(journalPath, JSON.stringify(journal, null, 2) + '\n');
}
