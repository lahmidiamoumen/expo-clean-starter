import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = process.cwd(), dir = mkdtempSync(join(tmpdir(), 'expo-feature-fixture-'));
function run(command, args, success = true) {
  const result = spawnSync(command, args, { cwd: dir, encoding: 'utf8' });
  assert.equal(result.status === 0, success, result.stdout + result.stderr);
  return result.stdout + result.stderr;
}
try {
  for (const name of ['src', 'app', 'tests', 'scripts', 'tooling', 'entity-specs', 'drizzle', 'package.json',
    'drizzle.config.ts', 'tsconfig.json', '.dependency-cruiser.cjs', 'eslint.config.mjs', '.jscpd.json', 'jest.offline.cjs', '.prettierrc.json', '.prettierignore']) {
    cpSync(join(root, name), join(dir, name), { recursive: true });
  }
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'junction');
  run(process.execPath, ['scripts/new-feature.mjs', 'Notes']);
  assert.ok(existsSync(join(dir, 'src/modules/notes/data/OfflineFirstNotesRepository.ts')));
  assert.match(readFileSync(join(dir, 'src/composition-root/featureRegistry.generated.ts'), 'utf8'), /notesRegistration/);
  run(process.execPath, ['scripts/new-feature.mjs', 'Notes'], false);
  run(process.execPath, [join(root, 'node_modules/eslint/bin/eslint.js'), 'src/modules/notes', 'src/composition-root/createNotesFeature.tsx']);
  run(process.execPath, [join(root, 'node_modules/jscpd/run-jscpd.js'), '--config', '.jscpd.json', 'src', 'app']);
  run(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '--noEmit']);
  run(process.execPath, [join(root, 'node_modules/dependency-cruiser/bin/dependency-cruise.mjs'),
    '--config', '.dependency-cruiser.cjs', 'src', 'app']);
  run(process.execPath, [join(root, 'node_modules/jest/bin/jest.js'), '--config', 'jest.offline.cjs', '--runInBand',
    '--coverage=false', 'tests/offline/notes.test.ts']);
  console.log('Feature generator emits a compiling, architecture-compliant, executable offline slice without overwriting files.');
} finally { rmSync(dir, { recursive: true, force: true }); }
