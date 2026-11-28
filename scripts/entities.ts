import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { entitySchema, type EntitySpec } from '../tooling/entity';
import { renderEntity } from '../tooling/entityRender';
import { generateLocalMigration, type ColumnRename } from '../tooling/localMigrations';

const check = process.argv.includes('--check');
const snapshotFile = 'entity-specs/schema.snapshot.json';
function write(path: string, content: string) {
  if (check) {
    if (!existsSync(path) || readFileSync(path, 'utf8') !== content) throw new Error('Generated artifact drift: ' + path);
  } else { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, content); }
}
function changes(previous: EntitySpec[], specs: EntitySpec[]): ColumnRename[] {
  const renames: ColumnRename[] = [];
  const snake = (name: string) => name.replace(/[A-Z]/g, c => '_' + c.toLowerCase());
  for (const old of previous) {
    const next = specs.find(spec => spec.table === old.table);
    if (!next || next.idField !== old.idField || next.behavior !== old.behavior) throw new Error('A table or identity change requires a reviewed migration.');
    for (const field of Object.keys(old.fields)) {
      if (field in next.fields) continue;
      const renamed = Object.entries(next.fields).find(([, value]) => value.renamedFrom === field);
      if (!renamed) throw new Error('Removed field ' + field + '. Declare renamedFrom or use a reviewed destructive migration.');
      if (renamed[1].type !== old.fields[field]?.type) throw new Error('Rename and type changes must use separate migrations.');
      renames.push({ table: old.table, from: snake(field), to: snake(renamed[0]) });
    }
  }
  return renames;
}
async function main() {
  const specs: EntitySpec[] = [];
  for (const name of readdirSync('entity-specs').filter(n => n.endsWith('.entity.ts')).sort()) {
    const imported: unknown = await import(pathToFileURL(resolve('entity-specs', name)).href);
    const value = (imported as { default: unknown }).default;
    specs.push(...entitySchema.array().parse(Array.isArray(value) ? value : [value]));
  }
  if (new Set(specs.map(s => s.table)).size !== specs.length || new Set(specs.map(s => s.exportName)).size !== specs.length) throw new Error('Duplicate table or export name.');
  const previous = existsSync(snapshotFile) ? entitySchema.array().parse(JSON.parse(readFileSync(snapshotFile, 'utf8'))) : [];
  const renames = changes(previous, specs);
  const imports: string[] = [], exports: string[] = [];
  for (const spec of specs) {
    const generated = renderEntity(spec), base = 'src/modules/' + spec.module;
    write(base + '/domain/' + spec.name + '.generated.ts', generated.model);
    write(base + '/data/local/' + spec.name + '.schema.generated.ts', generated.schema);
    imports.push("import { " + spec.exportName + " } from '../modules/" + spec.module + '/data/local/' + spec.name + ".schema.generated';");
    exports.push(spec.exportName);
  }
  write('src/composition-root/entitySchema.generated.ts', imports.join('\n') + '\nexport const entitySchema = { ' + exports.join(', ') + ' };\n');
  const schemaModule: { stockSchema: Record<string, unknown> } = await import('../src/composition-root/stockSchema');
  await generateLocalMigration(schemaModule.stockSchema, renames, check);
  if (!check) {
    const bundled = spawnSync(process.execPath, ['scripts/local-migrations.mjs'], { stdio: 'inherit' });
    if (bundled.status !== 0) throw new Error('Migration bundling failed.');
  }
  write(snapshotFile, JSON.stringify(specs, null, 2) + '\n');
  console.log(check ? 'Entity artifacts, schema snapshots and migrations agree.' : 'Generated models, Drizzle schemas and forward migrations.');
}
void main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
