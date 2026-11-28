import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const blocked = [
  /eslint-(?:disable|enable)/, /@ts-(?:ignore|nocheck|expect-error)/,
  /(?:istanbul|c8|v8)\s+ignore/,
  /\b(?:it|test|describe)(?:\s*\.[a-zA-Z]+)*\s*(?:\?\.)?\s*\.\s*(?:skip|only|todo)\b/,
  /\b[xf](?:it|test|describe)\s*\(/,
];
function inspect(path) {
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    const file = join(path, entry.name);
    if (entry.isDirectory()) inspect(file);
    else if (/\.(?:[cm]?[jt]sx?|sql)$/.test(file)) {
      const content = readFileSync(file, 'utf8');
      if (blocked.some(pattern => pattern.test(content))) throw new Error('suppression: ' + file);
    }
  }
}
for (const directory of process.argv.slice(2).length ? process.argv.slice(2) : ['src', 'app', 'tests']) inspect(directory);
