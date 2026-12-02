import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const sourceExtensions = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']);
const ignoredDirectories = new Set([
  '.git',
  '.expo',
  '.pnpm-store',
  'android',
  'coverage',
  'dist',
  'ios',
  'node_modules',
]);

function parseArguments(args) {
  if (args.length !== 2 || args[0] !== '--check' || !/^[a-z][a-z0-9-]*$/.test(args[1])) {
    throw new Error('Usage: node scripts/remove-feature.mjs --check <module-name>');
  }
  return args[1];
}

function sourceFiles(root) {
  const files = [];
  const visit = (directory) => {
    if (!statSync(directory, { throwIfNoEntry: false })?.isDirectory()) return;
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!ignoredDirectories.has(entry.name)) visit(path);
      } else if (sourceExtensions.has(extname(entry.name))) {
        files.push(path);
      }
    }
  };

  visit(root);
  return files;
}

function isWithin(candidate, parent) {
  const pathFromParent = relative(parent, candidate);
  return (
    pathFromParent === '' ||
    (!pathFromParent.startsWith('..' + sep) && pathFromParent !== '..' && !isAbsolute(pathFromParent))
  );
}

function moduleSpecifiers(sourceFile) {
  const specifiers = [];
  const visit = (node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      specifiers.push(node.moduleSpecifier.text);
    }
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
      specifiers.push(node.argument.literal.text);
    }
    if (
      ts.isCallExpression(node) &&
      node.arguments.length === 1 &&
      ts.isStringLiteral(node.arguments[0]) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
    ) {
      specifiers.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return specifiers;
}

function importsFeature(specifier, importer, featureRoot, featureName) {
  if (specifier.startsWith('.')) {
    return isWithin(resolve(dirname(importer), specifier), featureRoot);
  }

  const normalizedSpecifier = specifier.replaceAll('\\', '/');
  const featurePath = new RegExp('(?:^|/)modules/' + featureName + '(?:/|$)');
  return featurePath.test(normalizedSpecifier);
}

function inboundImports(root, featureName) {
  const featureRoot = resolve(root, 'src/modules', featureName);
  const references = [];

  for (const file of sourceFiles(root)) {
    if (isWithin(file, featureRoot)) continue;
    const source = readFileSync(file, 'utf8');
    const scriptKind = extname(file) === '.tsx' || extname(file) === '.jsx' ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, scriptKind);
    for (const specifier of moduleSpecifiers(sourceFile)) {
      if (importsFeature(specifier, file, featureRoot, featureName)) {
        references.push(`${relative(root, file).split(sep).join('/')} -> ${specifier}`);
      }
    }
  }

  return references;
}

function checkGeneratedRegistry(root) {
  const result = spawnSync(process.execPath, [join(root, 'scripts/feature-registry.mjs'), '--check'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (result.error) throw result.error;
  return result.status === 0 ? null : (result.stderr || result.stdout).trim();
}

function checkFeatureRemoval(root, featureName) {
  const errors = inboundImports(root, featureName);
  if (errors.length > 0) {
    console.error('Inbound imports remain:');
    for (const reference of errors) console.error('  ' + reference);
  }

  const registryError = checkGeneratedRegistry(root);
  if (registryError) console.error('Generated feature registry is inconsistent:\n' + registryError);

  if (errors.length > 0 || registryError) {
    console.error('Feature removal repository check failed. No files were changed.');
    return false;
  }

  console.log(
    `Feature removal repository check passed for ${featureName}. This checks repository state only; it cannot inspect installed databases or prove their outbox queues are drained.`,
  );
  return true;
}

try {
  const featureName = parseArguments(process.argv.slice(2));
  if (!checkFeatureRemoval(process.cwd(), featureName)) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
