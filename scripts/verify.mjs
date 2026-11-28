import { command, tool } from './process.mjs';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const fast = process.argv.includes('--fast');
const edit = process.argv.includes('--edit');
command(process.execPath, ['scripts/agents.mjs']);
command(process.execPath, ['scripts/sql-rls.mjs']);
command(process.execPath, ['scripts/routes.mjs']);
command(process.execPath, ['scripts/suppressions.mjs']);
command(process.execPath, ['scripts/migrations.mjs']);
command(process.execPath, ['scripts/feature-registry.mjs', '--check']);
tool('depcruise', ['--config', edit ? '.dependency-cruiser.edit.cjs' : '.dependency-cruiser.cjs', 'src', 'app']);
const touched = edit ? JSON.parse(process.env.EXPO_EDIT_FILES ?? '[]') : [];
tool('eslint', [...(touched.length ? touched : ['src', 'app', 'tests', 'scripts', 'tooling', 'entity-specs', 'drizzle.config.ts', 'eslint.config.mjs']),
  '--max-warnings=0', ...(edit ? ['--cache', '--cache-location', '.expo/eslintcache'] : [])]);
if (!edit) {
  tool('jscpd', ['--config', '.jscpd.json', 'src', 'app']);
  command(process.execPath, ['--test', 'tests/policy/migration-rls.test.mjs']);
  tool('prettier', ['--check', 'src', 'app', 'tests', '--ignore-unknown']);
  command(process.execPath, ['--import', 'tsx', 'scripts/entities.ts', '--check']);
  command(process.execPath, ['scripts/local-migrations.mjs', '--check']);
  tool('drizzle-kit', ['check']);
  tool('jest', ['--config', 'jest.offline.cjs', '--runInBand', '--coverage', '--coverageDirectory', 'coverage/offline']);
  tool('tsc', ['--noEmit']);
  tool('jest', ['--runInBand', '--coverage']);
  tool('jest', ['--config', 'jest.adapters.cjs', '--runInBand', '--coverage', '--coverageDirectory', 'coverage/adapters']);
  command(process.execPath, ['scripts/module-coverage.mjs']);
  command(process.execPath, ['scripts/coverage-fixtures.mjs']);
  command(process.execPath, ['scripts/fixtures-cache.mjs']);
  tool('knip', ['--config', 'knip.json']);
}
if (!fast && !edit) command(process.execPath, ['scripts/database-check.mjs']);
