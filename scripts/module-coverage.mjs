import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';
const maps = ['coverage/coverage-final.json', 'coverage/offline/coverage-final.json', 'coverage/adapters/coverage-final.json']
  .map(path => JSON.parse(readFileSync(path, 'utf8')));
function files(path) {
  return readdirSync(path, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(join(path, e.name)) : [join(path, e.name).replaceAll('\\', '/')]);
}
const groups = new Map();
for (const path of files('src/modules').filter(p => /\/(domain|application|data)\/.*\.ts$/.test(p))) {
  const code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, removeComments: true } }).outputText;
  if (!code.replace(/export\s*\{\s*\}\s*;?/g, '').trim()) continue;
  const coverage = maps.map(map => map[resolve(path)]).filter(Boolean);
  if (!coverage.length) throw new Error('Runtime module has no coverage instrumentation: ' + path);
  const key = path.split('/').slice(0, 4).join('/');
  const totals = groups.get(key) ?? { hit: 0, total: 0, branchHit: 0, branches: 0 };
  const statements = Object.values(coverage[0].s);
  const branches = Object.values(coverage[0].b).flat();
  totals.total += statements.length; totals.hit += statements.filter(n => n > 0).length;
  totals.branches += branches.length; totals.branchHit += branches.filter(n => n > 0).length;
  groups.set(key, totals);
}
for (const [path, value] of groups) {
  const [statements, branches] = path.endsWith('/data') ? [80, 60] : [90, 90];
  if ((value.total && value.hit / value.total * 100 < statements) ||
      (value.branches && value.branchHit / value.branches * 100 < branches)) throw new Error('Module coverage failed: ' + path);
}
console.log('Every module inherits coverage gates; uninstrumented runtime files are rejected.');
