import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
function check(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) { check(path); continue; }
    if (!/\.[jt]sx?$/.test(entry.name)) continue;
    if (/^(_layout|\+not-found|\+native-intent|\+html|\+middleware|\+sitemap)\./.test(entry.name) || /\+api\./.test(entry.name)) continue;
    const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
    const [statement] = source.statements;
    const clause = statement && ts.isExportDeclaration(statement) && statement.exportClause;
    if (source.statements.length !== 1 || !clause || !ts.isNamedExports(clause) ||
      !clause.elements.some(e => e.name.text === 'default') || !statement.moduleSpecifier ||
      !ts.isStringLiteral(statement.moduleSpecifier) || !/(^|\/)(presentation\/|modules\/[^/]+\/ui$)/.test(statement.moduleSpecifier.text)) {
      throw new Error('thin-screen-route: ' + path);
    }
  }
}
check(process.argv[2] ?? 'app');
