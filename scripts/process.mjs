import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

export function command(file, args, options = {}) {
  const result = spawnSync(file, args, { stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(file + ' failed (' + (result.status ?? result.signal) + ')');
}
export function bin(name) {
  const packages = { tsc: 'typescript', depcruise: 'dependency-cruiser' };
  const module = packages[name] ?? name;
  const manifest = join(import.meta.dirname, '..', 'node_modules', module, 'package.json');
  const pkg = JSON.parse(readFileSync(manifest, 'utf8'));
  const path = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin[name];
  return join(dirname(manifest), path);
}
export function tool(name, args, options) {
  command(process.execPath, [bin(name), ...args], options);
}
