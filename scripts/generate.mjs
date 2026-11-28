import { format, resolveConfig } from 'prettier';
import { existsSync, mkdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { dirname } from 'node:path';
const name = process.argv[2];
if (!name || !/^[A-Z][a-zA-Z0-9]{1,48}$/.test(name)) throw new Error('Usage: pnpm new:use-case PascalCaseName');
const module = name.replace(/[A-Z]/g, (letter, index) => (index ? '-' : '') + letter.toLowerCase());
const base = 'src/modules/' + module;
const files = new Map([
  [base + '/application/Port.ts', `import type { Result } from '../../../shared/domain/Result';
export interface Port { load(): Promise<Result<string, 'unavailable'>> }`],
  [base + '/application/run.ts', `import type { Port } from './Port';
export function create${name}(port: Port) { return () => port.load(); }`],
  [base + '/index.ts', "export type { Port } from './application/Port';"],
  ['tests/contracts/' + module + '.contract.ts', `import type { Port } from '../../${base}';
export function contract(open: () => Port) {
  it('preserves the unavailable result', async () => {
    expect(await open().load()).toEqual({ ok: false, error: 'unavailable' });
  });
}`],
  ['tests/unit/' + module + '.test.ts', `import { create${name} } from '../../${base}/application/run';
import { contract } from '../contracts/${module}.contract';
const open = () => ({ load: () => Promise.resolve({ ok: false as const, error: 'unavailable' as const }) });
contract(open);
it('orchestrates the port', async () => {
  expect(await create${name}(open())()).toEqual({ ok: false, error: 'unavailable' });
});`],
]);
for (const path of files.keys()) if (existsSync(path)) throw new Error('Already exists: ' + path);
const written = [];
try {
  for (const [path, content] of files) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, await format(content, { ...await resolveConfig(path), filepath: path }), { flag: 'wx' });
    written.push(path);
  }
} catch (error) { for (const path of written.reverse()) unlinkSync(path); throw error; }
console.log('Scaffolded ' + module + '. Define its actual behavior and connect it to the app.');
