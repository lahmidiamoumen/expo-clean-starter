import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const types = execFileSync('supabase', ['gen', 'types', 'typescript', '--local', '--schema', 'public'], { encoding: 'utf8' });
writeFileSync('src/shared/data/supabase/database.ts', types.replace(/\r\n/g, '\n'));
