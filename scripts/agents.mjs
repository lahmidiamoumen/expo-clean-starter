// Keeps the Codex and Claude Code setups equivalent. Usage: node scripts/agents.mjs [repo-dir]
// Dependency-free so it runs before anything is installed.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '.');
const problems = [];
const fail = (rule, message) => problems.push(rule + ': ' + message);
const text = path => readFileSync(join(root, path), 'utf8').replace(/\r\n/g, '\n');
const required = path => existsSync(join(root, path)) || (fail('missing-file', path), false);
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
const names = tool => [...text('.claude/settings.json').matchAll(new RegExp('"' + tool + '\\(/(.+?)(?:/\\*\\*)?\\)"', 'g'))].map(m => m[1]);
const protectedRoots = ['scripts', 'tooling', 'tests/invariants', 'tests/support', 'tests/fakes',
  'supabase/tests/invariants', 'supabase/config.toml', '.github', '.codex', '.claude', '.agents',
  'package.json', 'pnpm-lock.yaml', 'app.json', 'eas.json', '.node-version', '.nvmrc', '.gitattributes'];
const codeOwned = ['app.json', 'eas.json', '.node-version', '.nvmrc', '.gitattributes', 'supabase/config.toml'];

if (['AGENTS.md', 'CLAUDE.md', '.codex/config.toml', '.codex/hooks.json', '.claude/settings.json'].map(required).every(Boolean)) {
  if (text('AGENTS.md').trimEnd().split('\n').length > 100) fail('instructions-length', 'AGENTS.md must stay at 100 lines or fewer.');
  if (text('CLAUDE.md').split('\n').find(line => line.trim()) !== '@AGENTS.md') fail('claude-import', 'CLAUDE.md must begin with the line @AGENTS.md.');

  const codex = [...text('.codex/config.toml').matchAll(/^"([^"]+)"\s*=\s*"read"\s*$/gm)].map(m => m[1]);
  const settings = JSON.parse(text('.claude/settings.json'));
  const sandbox = (settings.sandbox?.filesystem?.denyWrite ?? []).map(p => p.replace(/^\.\//, ''));
  const edit = names('Edit');
  const write = names('Write');
  for (const [label, claude] of [['sandbox denyWrite', sandbox], ['Edit deny rules', edit], ['Write deny rules', write]]) {
    if (!same(codex, claude)) fail('protected-paths', 'Codex read-only list and Claude ' + label + ' differ: ' + [...new Set([...codex.filter(p => !claude.includes(p)), ...claude.filter(p => !codex.includes(p))])].join(', '));
  }
  for (const path of codex) if (!existsSync(join(root, path))) fail('stale-protected-path', path + ' does not exist.');
  for (const path of protectedRoots) if (!codex.includes(path)) fail('missing-protected-root', path);
  const owners = text('.github/CODEOWNERS');
  for (const path of codeOwned) if (!owners.includes('/' + path + ' ')) fail('codeowners', path + ' is not protected.');
  if (settings.sandbox?.enabled !== true || settings.sandbox?.allowUnsandboxedCommands !== false) fail('sandbox', 'Claude sandbox must be enabled with allowUnsandboxedCommands false.');

  const codexHooks = JSON.parse(text('.codex/hooks.json')).hooks ?? {};
  for (const [agent, hooks] of [['Codex', codexHooks], ['Claude', settings.hooks ?? {}]]) {
    for (const event of ['PostToolUse', 'Stop']) {
      if (!JSON.stringify(hooks[event] ?? []).includes('scripts/agent-hook.mjs')) fail('hooks', agent + ' ' + event + ' must call scripts/agent-hook.mjs.');
    }
  }
}
const skills = dir => existsSync(join(root, dir)) ? readdirSync(join(root, dir)).sort() : [];
const codexSkills = skills('.agents/skills');
if (!same(codexSkills, skills('.claude/skills'))) fail('skill-drift', '.agents/skills and .claude/skills list different skills.');
for (const name of codexSkills) {
  const [a, b] = ['.agents/skills/', '.claude/skills/'].map(dir => dir + name + '/SKILL.md');
  if (!required(a) || !required(b)) continue;
  if (!readFileSync(join(root, a)).equals(readFileSync(join(root, b)))) fail('skill-drift', name + ' differs between the agent skill copies.');
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('Codex and Claude Code setups agree.');
