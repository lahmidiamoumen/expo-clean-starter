const { readdirSync } = require('node:fs');
const modules = readdirSync('src/modules', { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name);
const error = (name, from, to) => ({ name, severity: 'error', from, to });
const rules = [
  error('shared-no-modules', { path: '^src/shared/' }, { path: '^src/(modules|composition-root|presentation)/|^app/' }),
  error('shared-domain-pure', { path: '^src/shared/domain/' }, { pathNot: '^src/shared/domain/' }),
  error('module-ui-no-shell', { path: '^src/modules/[^/]+/presentation/' }, { path: '^src/presentation/' }),
  error('presentation-no-database', { path: '^src/(modules/[^/]+/presentation|presentation)/|^app/' }, { path: '@supabase/|drizzle-orm|expo-sqlite' }),
  error('shell-public-only', { path: '^src/presentation/' }, { path: '^src/(modules/[^/]+/(?!index\\.ts$|ui\\.ts$)|shared/data/|composition-root/)' }),
  error('route-boundary', { path: '^app/(?!_layout\\.tsx$)' }, { path: '^src/(?!presentation/|modules/[^/]+/ui\\.ts$)' }),
  error('bootstrap-boundary', { path: '^app/_layout\\.tsx$' }, { path: '^src/(?!presentation/|composition-root/|shared/ui/theme/index\\.ts$)' }),
  error('shared-ui-public', { path: '^src/(?!shared/ui/)' }, { path: '^src/shared/ui/[^/]+/(?!index\\.ts$)' }),
  error('no-cycles', {}, { circular: true }),
  error('resolved-imports', {}, { couldNotResolve: true }),
  error('no-orphans', { orphan: true, path: '^src/', pathNot: '\\.web\\.ts$' }, {}),
];
for (const module of modules) {
  const base = '^src/modules/' + module + '/';
  rules.push(
    error(module + '-domain', { path: base + 'domain/' }, { pathNot: base + 'domain/|^src/shared/domain/' }),
    error(module + '-application', { path: base + 'application/' }, {
      pathNot: base + '(domain|application)/|^src/shared/domain/|^src/modules/[^/]+/index\\.ts$',
    }),
    error(module + '-public', { path: base + 'index\\.ts$' }, { pathNot: base + '(domain|application)/' }),
    error(module + '-ui-public', { path: base + 'ui\\.ts$' }, { pathNot: base + 'presentation/' }),
    error(module + '-private', { path: '^src/modules/(?!' + module + '/)[^/]+/' }, { path: base, pathNot: base + 'index\\.ts$' }),
    error(module + '-presentation', { path: base + 'presentation/' }, { path: base + 'data/|^src/(shared/data/|composition-root/)' }),
    error(module + '-data', { path: base + 'data/' }, { path: '^src/(presentation/|composition-root/)|^app/|' + base + 'presentation/' }),
  );
}
module.exports = {
  forbidden: rules,
  options: { tsConfig: { fileName: 'tsconfig.json' }, tsPreCompilationDeps: true,
    doNotFollow: { path: 'node_modules' }, enhancedResolveOptions: {
      extensions: ['.ts', '.tsx', '.js', '.json'],
      conditionNames: ['types', 'import', 'default'],
      exportsFields: ['exports'],
    } },
};
