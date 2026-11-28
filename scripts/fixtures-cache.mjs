import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { command } from './process.mjs';
const hash = createHash('sha256').update(process.version).update(resolve('.'));
function include(path) {
  for (const entry of readdirSync(path, { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name))) {
    const name = join(path, entry.name);
    if (entry.isDirectory()) include(name); else hash.update(name).update(readFileSync(name));
  }
}
for (const path of ['scripts', 'tooling', 'entity-specs', 'drizzle', 'src', 'app', 'tests']) include(path);
for (const path of ['.dependency-cruiser.cjs', '.dependency-cruiser.edit.cjs', 'eslint.config.mjs', '.jscpd.json', 'tsconfig.json', 'pnpm-lock.yaml', '.prettierrc.json', '.prettierignore', 'package.json', 'drizzle.config.ts', 'jest.offline.cjs']) hash.update(readFileSync(path));
const dir = join(tmpdir(), 'expo-starter-fixtures');
const stamp = join(dir, hash.digest('hex'));
if (!process.env.CI && existsSync(stamp)) console.log('Unchanged negative/generator fixtures passed previously.');
else {
  command(process.execPath, ['scripts/fixtures.mjs']);
  command(process.execPath, ['scripts/generator-fixtures.mjs']);
  command(process.execPath, ['scripts/feature-generator-fixtures.mjs']);
  command(process.execPath, ['scripts/migration-fixtures.mjs']);
  mkdirSync(dir, { recursive: true, mode: 0o700 }); writeFileSync(stamp, 'passed', { mode: 0o600 });
}
