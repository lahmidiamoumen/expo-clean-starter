import { cpSync, mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';

const root = process.cwd(), dir = mkdtempSync(join(tmpdir(), 'expo-entity-fixture-'));
function generate(success = true) {
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/entities.ts'], { cwd: dir, encoding: 'utf8' });
  assert.equal(result.status === 0, success, result.stdout + result.stderr);
}
function migrations() { return readdirSync(join(dir, 'drizzle')).filter(n => n.endsWith('.sql')).sort(); }
try {
  for (const name of ['src', 'scripts', 'tooling', 'entity-specs', 'drizzle', 'package.json', 'drizzle.config.ts']) {
    cpSync(join(root, name), join(dir, name), { recursive: true });
  }
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'junction');
  const db = new DatabaseSync(':memory:');
  try {
    for (const name of migrations()) db.exec(readFileSync(join(dir, 'drizzle', name), 'utf8'));
    db.exec("INSERT INTO stock_items(tenant_id,item_id,name,active) VALUES('tenant','item','Survivor',1)");
    writeFileSync(join(dir, 'entity-specs', 'reference.entity.ts'), `import {defineEntity} from '../tooling/entity';
export default defineEntity({name:'ReferenceNote',module:'notes',table:'reference_notes',exportName:'referenceNotes',
behavior:'server-owned',idField:'id',fields:{id:{type:'uuid'},text:{type:'string'}}});`);
    const original = new Set(migrations());
    generate();
    for (const name of migrations().filter(n => !original.has(n))) db.exec(readFileSync(join(dir, 'drizzle', name), 'utf8'));
    assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE name='reference_notes'").get());
    const source = join(dir, 'entity-specs', 'stock.entity.ts');
    const initial = readFileSync(source, 'utf8');
    writeFileSync(source, initial.replace("name: { type: 'string' }", "label: { type: 'string' }"));
    generate(false);
    writeFileSync(source, initial.replace("name: { type: 'string' }", "label: { type: 'string', renamedFrom: 'name' }"));
    const beforeRename = new Set(migrations());
    generate();
    for (const name of migrations().filter(n => !beforeRename.has(n))) db.exec(readFileSync(join(dir, 'drizzle', name), 'utf8'));
    assert.equal(db.prepare('SELECT label FROM stock_items').get().label, 'Survivor');
    const after = migrations();
    generate();
    assert.deepEqual(migrations(), after);
    console.log('Entity generation registers new tables, preserves renamed data and emits no duplicate migration.');
  } finally { db.close(); }
} finally { rmSync(dir, { recursive: true, force: true }); }
