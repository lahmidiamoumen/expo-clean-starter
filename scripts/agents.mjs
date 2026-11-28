// Check the Codex policy without requiring dependencies or a database service.
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
const root = resolve(process.argv[2] ?? '.');
const problems = [];
const fail = (rule, message) => problems.push(rule + ': ' + message);
const text = path => readFileSync(join(root, path), 'utf8').replaceAll('\r\n', '\n');
const required = path => existsSync(join(root, path)) || (fail('missing-file', path), false);
const protectedRoots = ['scripts', 'tooling', 'tests/invariants', 'tests/support', 'tests/fakes', 'tests/policy',
  'supabase/tests/invariants', 'supabase/config.toml', '.github', '.codex', '.agents', 'AGENTS.md',
  'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'app.json', 'eas.json', '.node-version', '.nvmrc', '.gitattributes',
  '.jscpd.json', '.prettierrc.json', '.prettierignore'];
const mandatory = ['AGENTS.md', '.codex/config.toml', '.codex/hooks.json', '.agents/regression-tests.json',
  '.agents/skills/feature-workflow/SKILL.md', '.github/CODEOWNERS'];
if (mandatory.map(required).every(Boolean)) {
  if (text('AGENTS.md').trimEnd().split('\n').length > 100) fail('instructions-length', 'AGENTS.md must stay at 100 lines or fewer.');
  const config = text('.codex/config.toml');
  if (!/^default_permissions\s*=\s*"expo-kit"$/m.test(config)) fail('permissions', 'The protected profile must be the default.');
  const paths = [...config.matchAll(/^"([^"]+)"\s*=\s*"read"\s*$/gm)].map(match => match[1]);
  for (const path of paths) if (!existsSync(join(root, path))) fail('stale-protected-path', path);
  for (const path of protectedRoots) if (!paths.includes(path)) fail('missing-protected-root', path);
  const tests = JSON.parse(text('.agents/regression-tests.json'));
  if (!Array.isArray(tests) || tests.length === 0) fail('regressions', 'The accepted regression list must not be empty.');
  else for (const path of tests) {
    if (!existsSync(join(root, path))) fail('missing-regression', path);
    if (!paths.includes(path)) fail('unprotected-regression', path);
  }
  const owners = text('.github/CODEOWNERS');
  for (const path of ['app.json', 'eas.json', '.node-version', '.nvmrc', '.gitattributes', 'supabase/config.toml', 'patches/']) {
    if (!owners.includes('/' + path + ' ')) fail('codeowners', path + ' is not protected.');
  }
  const hooks = JSON.parse(text('.codex/hooks.json')).hooks ?? {};
  for (const event of ['PostToolUse', 'Stop']) {
    if (!JSON.stringify(hooks[event] ?? []).includes('scripts/agent-hook.mjs')) fail('hooks', event + ' must call scripts/agent-hook.mjs.');
  }
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('Codex permissions, protected regressions and hooks are valid.');
