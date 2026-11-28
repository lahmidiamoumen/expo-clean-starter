import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tool, command } from './process.mjs';

// Generate from the migrated local stack. CI starts a fresh stack before this command.
const generated = execFileSync('supabase', ['gen', 'types', 'typescript', '--local', '--schema', 'public'], { encoding: 'utf8' });
const committed = readFileSync('src/shared/data/supabase/database.ts', 'utf8');
if (generated.replace(/\r\n/g, '\n').trim() !== committed.trim()) {
  throw new Error('Database types drifted. Run pnpm db:types after applying local migrations.');
}
command('supabase', ['test', 'db']);
const output = execFileSync('supabase', ['status', '-o', 'env'], { encoding: 'utf8' });
const vars = Object.fromEntries([...output.matchAll(/^(API_URL|ANON_KEY|SERVICE_ROLE_KEY|DB_URL)="?([^"\r\n]+)"?$/gm)]
  .map(match => [match[1], match[2]]));
for (const key of ['API_URL', 'ANON_KEY', 'SERVICE_ROLE_KEY']) if (!vars[key]) throw new Error('Missing ' + key);
tool('jest', ['--config', 'jest.integration.cjs', '--runInBand'], { env: { ...process.env, ...vars } });
