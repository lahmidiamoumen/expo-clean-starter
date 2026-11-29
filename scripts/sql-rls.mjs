import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function quotedEnd(sql, start, quote, escapes = false) {
  for (let i = start + 1; i < sql.length; i++) {
    if (escapes && sql[i] === '\\') { i++; continue; }
    if (sql[i] !== quote) continue;
    if (sql[i + 1] === quote) { i++; continue; }
    return i + 1;
  }
  throw new Error('Unterminated SQL quote.');
}

function commentEnd(sql, start) {
  let depth = 1;
  for (let i = start + 2; i < sql.length; i++) {
    if (sql.slice(i, i + 2) === '/*') { depth++; i++; }
    else if (sql.slice(i, i + 2) === '*/') { if (--depth === 0) return i + 2; i++; }
  }
  throw new Error('Unterminated SQL comment.');
}

function statements(sql) {
  const result = [], tokens = [];
  for (let i = 0; i < sql.length;) {
    const rest = sql.slice(i);
    if (/^\s/.test(rest)) { i++; continue; }
    if (rest.startsWith('--')) { const end = sql.indexOf('\n', i); i = end < 0 ? sql.length : end + 1; continue; }
    if (rest.startsWith('/*')) { i = commentEnd(sql, i); continue; }
    if (sql[i] === "'") { const end = quotedEnd(sql, i, "'", /(?:^|[^\w$])e$/i.test(sql.slice(0, i))); tokens.push(/^'(true|on|yes|1)'$/i.test(sql.slice(i, end)) ? '@enabled' : '@literal'); i = end; continue; }
    if (sql[i] === '"') {
      const end = quotedEnd(sql, i, '"'); tokens.push('@id:' + sql.slice(i + 1, end - 1).replaceAll('""', '"')); i = end; continue;
    }
    const dollar = /^(\$(?:[a-z_][a-z0-9_]*)?\$)/i.exec(rest)?.[0];
    if (dollar) {
      const end = sql.indexOf(dollar, i + dollar.length);
      if (end < 0) throw new Error('Unterminated dollar quote.');
      i = end + dollar.length; tokens.push('@literal'); continue;
    }
    if (sql[i] === ';') { result.push(tokens.splice(0)); i++; continue; }
    const word = /^[a-z_][\w$]*/i.exec(rest)?.[0];
    if (word) { tokens.push(word.toLowerCase()); i += word.length; }
    else { tokens.push(sql[i]); i++; }
  }
  if (tokens.length) result.push(tokens);
  return result;
}

function identifier(token) {
  if (token?.startsWith('@id:')) return token.slice(4);
  if (token && /^[a-z_][\w$]*$/i.test(token)) return token;
  throw new Error('Expected an explicit table identifier.');
}

function tableName(tokens, offset) {
  const first = identifier(tokens[offset]);
  return tokens[offset + 1] === '.'
    ? { schema: first, name: identifier(tokens[offset + 2]), end: offset + 3 }
    : { schema: 'public', name: first, end: offset + 1 };
}
const key = table => JSON.stringify([table.schema, table.name]);

function createTable(tokens, tables) {
  let offset = 1;
  if (['temp', 'temporary'].includes(tokens[offset])) return;
  if (tokens[offset] === 'unlogged') offset++;
  if (tokens[offset] !== 'table') return;
  offset++;
  const conditional = tokens[offset] === 'if';
  if (conditional) offset += 3;
  const table = tableName(tokens, offset);
  if (!conditional || !tables.has(key(table))) tables.set(key(table), { ...table, rls: false });
}

function alterTable(tokens, tables) {
  let offset = 2;
  if (tokens[offset] === 'if') offset += 2;
  if (tokens[offset] === 'only') offset++;
  const name = tableName(tokens, offset);
  const table = tables.get(key(name)) ?? { ...name, rls: false };
  for (let i = name.end; i < tokens.length; i++) {
    if (tokens.slice(i + 1, i + 4).join(' ') === 'row level security') {
      if (tokens[i] === 'enable') table.rls = true;
      if (tokens[i] === 'disable') table.rls = false;
    }
  }
  tables.delete(key(name));
  if (tokens[name.end] === 'rename' && tokens[name.end + 1] === 'to') table.name = identifier(tokens[name.end + 2]);
  if (tokens[name.end] === 'set' && tokens[name.end + 1] === 'schema') table.schema = identifier(tokens[name.end + 2]);
  tables.set(key(table), table);
}

function grantsRole(tokens, to, role) {
  if (to < 0) return false;
  let i = to + 1;
  do {
    if (tokens[i] === 'group') i++;
    if (identifier(tokens[i++]) === role) return true;
  } while (tokens[i++] === ',');
  return false;
}

function checkPolicy(tokens, schemas) {
  // CREATE and ALTER POLICY both start with policy_name ON table_name.
  const table = tableName(tokens, 4);
  if (!schemas.includes(table.schema) || tokens[table.end] === 'rename') return;
  const using = tokens.indexOf('using', table.end);
  const check = tokens.indexOf('with', table.end);
  const header = tokens.slice(table.end, Math.min(...[using, check, tokens.length].filter(i => i >= 0)));
  const to = header.indexOf('to');
  if ((tokens[0] === 'create' && to < 0) || grantsRole(header, to, 'public')) {
    throw new Error('Policy on ' + table.schema + '.' + table.name + ' targets PUBLIC; specify its intended roles.');
  }
  if (using < 0) return;
  const expression = tokens.slice(using + 1, check < 0 ? tokens.length : check);
  let first = 0, last = expression.length - 1;
  while (expression[first] === '(' && expression[last] === ')') { first++; last--; }
  if (first === last && expression[first] === 'true') {
    throw new Error('Unconditional USING (true) policy on ' + table.schema + '.' + table.name);
  }
}

function checkView(tokens, schemas) {
  const creating = tokens[0] === 'create';
  let i = tokens[1] === 'or' && tokens[2] === 'replace' ? 3 : 1;
  if (creating && tokens[i] === 'recursive') i++;
  if (tokens[i++] !== 'view') return;
  if (!creating && tokens[i] === 'if') i += 2;
  const view = tableName(tokens, i);
  if (!schemas.includes(view.schema)) return;
  const as = tokens.indexOf('as', view.end);
  const header = tokens.slice(view.end, as < 0 ? tokens.length : as);
  const clause = creating ? header.indexOf('with') : 0;
  if (!creating && !['set', 'reset'].includes(header[0])) return;
  const options = clause >= 0 && header[clause + 1] === '(' ? header.slice(clause + 2) : [];
  const invoker = options.findIndex(token => token === 'security_invoker' || token === '@id:security_invoker');
  if (!creating && invoker < 0) return;
  const value = options[invoker + 2];
  const enabled = options[invoker + 1] === '=' ? ['true', 'on', 'yes', '1', '@enabled'].includes(value) : true;
  if (invoker < 0 || header[0] === 'reset' || !enabled) {
    throw new Error('Exposed view ' + view.schema + '.' + view.name + ' requires security_invoker = true.');
  }
}

function applyStatement(tokens, tables, schemas) {
  if (tokens[0] === 'create' || tokens[0] === 'alter') {
    if (tokens[1] === 'policy') checkPolicy(tokens, schemas);
    checkView(tokens, schemas);
  }
  const defaultGrant = tokens.slice(0, 3).join(' ') === 'alter default privileges' && tokens.includes('grant');
  if ((tokens[0] === 'grant' || defaultGrant) && grantsRole(tokens, tokens.indexOf('to'), 'anon')) {
    throw new Error('GRANT to anon gives privileges to the unauthenticated role.');
  }
  if (['do', 'execute', 'call'].includes(tokens[0])) throw new Error('Keep migration DDL explicit; procedural execution cannot be checked statically.');
  if (tokens[0] === 'create' && tokens[1] === 'schema' && tokens.includes('table')) throw new Error('Declare tables in separate CREATE TABLE statements.');
  if (tokens[0] === 'create' && tokens[1] === 'foreign') throw new Error('Foreign tables need an explicit reviewed exposure policy.');
  if (tokens[0] === 'create') createTable(tokens, tables);
  if (tokens[0] === 'alter' && tokens[1] === 'table') alterTable(tokens, tables);
  if (tokens[0] === 'drop' && tokens[1] === 'table') {
    let offset = tokens[2] === 'if' ? 4 : 2;
    do { const table = tableName(tokens, offset); tables.delete(key(table)); offset = table.end + 1; }
    while (tokens[offset - 1] === ',');
  }
}

export function checkMigrationRls(files, schemas = ['public']) {
  const tables = new Map();
  for (const file of files) {
    try { for (const tokens of statements(file.sql)) applyStatement(tokens, tables, schemas); }
    catch (error) { throw new Error(file.name + ': ' + error.message); }
    const missing = [...tables.values()].filter(table => schemas.includes(table.schema) && !table.rls);
    if (missing.length) throw new Error(file.name + ': exposed tables without RLS: ' + missing.map(table => table.schema + '.' + table.name).join(', '));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const config = readFileSync('supabase/config.toml', 'utf8');
  const api = config.split(/^\[api\]\s*$/m)[1]?.split(/^\[/m)[0];
  const schemaList = api?.match(/\bschemas\s*=\s*\[([^\]]*)\]/)?.[1];
  if (!schemaList) throw new Error('Cannot determine exposed API schemas.');
  const schemas = [...schemaList.matchAll(/["']([a-z_][\w$]*)["']/gi)].map(match => match[1]);
  if (!schemas.length) throw new Error('No exposed API schemas were parsed.');
  const files = readdirSync('supabase/migrations').filter(name => name.endsWith('.sql')).sort()
    .map(name => ({ name, sql: readFileSync('supabase/migrations/' + name, 'utf8') }));
  checkMigrationRls(files, schemas);
  console.log('Static migration check: table RLS, policy roles and predicates, view invoker options and grants passed.');
}
