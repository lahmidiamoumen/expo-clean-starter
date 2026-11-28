import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const directory = process.argv[2] ?? 'dist';
const { fileMetadata } = JSON.parse(readFileSync(join(directory, 'metadata.json'), 'utf8'));
const budget = 5 * 1024 * 1024;
for (const platform of ['android', 'ios']) {
  const { bundle, assets } = fileMetadata[platform];
  const files = new Set([bundle, ...assets.map(asset => asset.path)]);
  const bytes = [...files].reduce((total, path) => total + statSync(join(directory, path)).size, 0);
  console.log(platform + ' export: ' + bytes + ' bytes (budget ' + budget + ')');
  if (bytes > budget) throw new Error(platform + ' export exceeds its 5 MiB budget');
}
