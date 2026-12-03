import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { bin } from './process.mjs';

const root = resolve('.');
const require = createRequire(import.meta.url);
const config = require('../.dependency-cruiser.cjs');
const exercised = new Set();
const dir = mkdtempSync(join(tmpdir(), 'expo-fixtures-'));
function file(name, content) {
  mkdirSync(dirname(join(dir, name)), { recursive: true });
  writeFileSync(join(dir, name), content);
}
function run(name, args, cwd = dir) {
  const result = spawnSync(process.execPath, [bin(name), ...args], { cwd, encoding: 'utf8' });
  if (result.error) throw result.error;
  return result;
}
function graph(files, expected) {
  rmSync(join(dir, 'src'), { recursive: true, force: true });
  rmSync(join(dir, 'app'), { recursive: true, force: true });
  for (const module of readdirSync('src/modules')) mkdirSync(join(dir, 'src/modules', module), { recursive: true });
  for (const [name, content] of Object.entries(files)) file(name, content);
  const args = ['--config', join(root, '.dependency-cruiser.cjs'), 'src', ...(files['app/index.tsx'] || files['app/_layout.tsx'] ? ['app'] : [])];
  const report = run('depcruise', [...args, '--output-type', 'json']);
  const violations = JSON.parse(report.stdout).summary.violations.map(v => v.rule.name);
  const gate = run('depcruise', [...args, '--output-type', 'err']);
  if (expected) {
    assert.ok(violations.includes(expected), expected + ': ' + report.stdout);
    assert.ok(gate.status > 0, expected + ' gate accepted the fixture');
    exercised.add(expected);
  } else assert.equal(gate.status, 0, gate.stdout + gate.stderr);
}
try {
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'junction');
  file('tsconfig.json', JSON.stringify({ compilerOptions: { strict: true, noUncheckedIndexedAccess: true, noEmit: true, types: [], skipLibCheck: true }, include: ['**/*.ts'] }));
  graph({ 'app/_layout.tsx': 'export {ThemeProvider} from "../src/shared/ui/theme";', 'src/shared/ui/theme/index.ts': 'export const ThemeProvider=1;' }, undefined);
  graph({ 'src/presentation/a.ts': 'export {Button} from "../shared/ui/button/Button";', 'src/shared/ui/button/Button.tsx': 'export const Button=1;', 'src/shared/ui/button/index.ts': 'export {Button} from "./Button";' }, 'shared-ui-public');
  graph({ 'src/presentation/a.ts': 'export {Button} from "../shared/ui/button";', 'src/shared/ui/button/Button.tsx': 'export const Button=1;', 'src/shared/ui/button/index.ts': 'export {Button} from "./Button";' }, undefined);
  graph({ 'src/shared/domain/a.ts': 'export const n = 1;', 'src/modules/auth/application/a.ts': 'export {n} from "../../../shared/domain/a";' }, undefined);
  for (const module of readdirSync('src/modules')) {
    const b = 'src/modules/' + module + '/';
    const other = module === 'auth' ? 'tenancy' : 'auth';
    const cross = 'src/modules/' + other + '/application/probe.ts';
    for (const [rule, files] of [
      ['domain', { [b + 'domain/a.ts']: 'export type {User} from "@supabase/supabase-js";' }],
      ['application', { [b + 'application/a.ts']: 'export {n} from "../data/a";', [b + 'data/a.ts']: 'export const n=1;' }],
      ['public', { [b + 'index.ts']: 'export {n} from "./data/a";', [b + 'data/a.ts']: 'export const n=1;' }],
      ['ui-public', { [b + 'ui.ts']: 'export {n} from "./data/a";', [b + 'data/a.ts']: 'export const n=1;' }],
      ['private', { [cross]: 'export {n} from "../../' + module + '/domain/a";', [b + 'domain/a.ts']: 'export const n=1;' }],
      ['presentation', { [b + 'presentation/a.ts']: 'export {n} from "../data/a";', [b + 'data/a.ts']: 'export const n=1;' }],
      ['data', { [b + 'data/a.ts']: 'export {n} from "../presentation/a";', [b + 'presentation/a.ts']: 'export const n=1;' }],
    ]) graph(files, module + '-' + rule);
  }
  graph({ 'src/shared/data/a.ts': 'export {n} from "../../modules/auth/domain/a";', 'src/modules/auth/domain/a.ts': 'export const n=1;' }, 'shared-no-modules');
  graph({ 'src/shared/domain/a.ts': 'export const n=1; export {x} from "../data/a";', 'src/shared/data/a.ts': 'export const x=1;' }, 'shared-domain-pure');
  graph({ 'src/presentation/a.ts': 'export {createClient} from "@supabase/supabase-js";' }, 'presentation-no-database');
  graph({ 'src/presentation/a.ts': 'export {n} from "../modules/auth/data/a";', 'src/modules/auth/data/a.ts': 'export const n=1;' }, 'shell-public-only');
  for (const [entry, rule] of [['index', 'route'], ['_layout', 'bootstrap']]) {
    graph({ ['app/' + entry + '.tsx']: 'export {n} from "../src/shared/data/a";', 'src/shared/data/a.ts': 'export const n=1;' }, rule + '-boundary');
  }
  graph({ 'src/shared/domain/a.ts': 'export {b} from "./b";export const a=1;', 'src/shared/domain/b.ts': 'export {a} from "./a";export const b=2;' }, 'no-cycles');
  graph({ 'src/shared/domain/a.ts': 'export {x} from "./missing";' }, 'resolved-imports');
  graph({ 'src/modules/stock/presentation/a.ts': 'export {x} from "../../../presentation/a";', 'src/presentation/a.ts': 'export const x=1;' }, 'module-ui-no-shell');
  graph({ 'src/shared/domain/a.ts': 'export const x=1;' }, 'no-orphans');
  assert.deepEqual([...exercised].sort(), config.forbidden.map(r => r.name).sort());

  // Typed ESLint needs the fixture's TS project. Copy the same policy with only its project root rebound.
  file('eslint.config.mjs', `import base from "${pathToFileURL(join(root, 'eslint.config.mjs')).href}";export default base.map(c=>c.languageOptions?.parserOptions?.project?{...c,languageOptions:{...c.languageOptions,parserOptions:{...c.languageOptions.parserOptions,tsconfigRootDir:import.meta.dirname}}}:c);`);
  for (const [source, rule] of [
    ['export type Value = any;', '@typescript-eslint/no-explicit-any'],
    ['async function work() { await Promise.resolve(); } work();', '@typescript-eslint/no-floating-promises'],
    ['import {useState} from "react";export function useExample(flag:boolean){if(flag)useState(0);}', 'react-hooks/rules-of-hooks'],
  ]) {
    file('src/probe.ts', source);
    const lint = run('eslint', ['src/probe.ts', '--format', 'json']);
    assert.ok(lint.status > 0);
    assert.ok(JSON.parse(lint.stdout)[0].messages.some(m => m.ruleId === rule), lint.stdout);
  }
  file('src/probe.ts', 'const values: string[] = []; export const value: string = values[0];');
  const tsc = run('tsc', ['--project', 'tsconfig.json']);
  assert.ok(tsc.status > 0);
  assert.match(tsc.stdout, /TS2322/);
  file('src/probe.ts', 'export const value: string = undefined;');
  assert.match(run('tsc', ['--project', 'tsconfig.json']).stdout, /TS2322/);
  for (const marker of ['eslint-disable', '@ts-nocheck', 'istanbul ignore next', "it.skip('x', () => {})", "test.only('x', () => {})"]) {
    file('marker.ts', marker);
    const check = spawnSync(process.execPath, [join(root, 'scripts/suppressions.mjs'), dir], { encoding: 'utf8' });
    assert.ok(check.status > 0);
    assert.match(check.stderr, /suppression:/);
  }
  console.log('All ' + exercised.size + ' dependency rules and lint, type and suppression negatives rejected.');
} finally { rmSync(dir, { recursive: true, force: true }); }
