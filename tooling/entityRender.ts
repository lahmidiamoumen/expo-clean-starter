import type { EntitySpec } from './entity';
const snake = (name: string) => name.replace(/[A-Z]/g, c => '_' + c.toLowerCase());
export function renderEntity(spec: EntitySpec) {
  const fields: EntitySpec['fields'] = { tenantId: { type: 'uuid' as const },
    ...(spec.behavior === 'append-only' ? { operationId: { type: 'uuid' as const }, actorId: { type: 'uuid' as const } } : {}), ...spec.fields };
  const tsType = { uuid: 'string', string: 'string', integer: 'number', boolean: 'boolean' };
  const model = 'export interface ' + spec.name + ' {\n' + Object.entries(fields)
    .map(([key, value]) => '  readonly ' + key + (('optional' in value && value.optional) ? '?' : '') + ': ' + tsType[value.type] + ';').join('\n') + '\n}\n';
  const columns = Object.entries(fields).map(([key, value]) => {
    const expression = value.type === 'integer' || value.type === 'boolean' ? 'integer' : 'text';
    return '  ' + key + ': ' + expression + "('" + snake(key) + "'" +
      (value.type === 'boolean' ? ", { mode: 'boolean' }" : '') + ')' + (('optional' in value && value.optional) ? '' : '.notNull()') + ',';
  });
  if (spec.behavior === 'append-only') columns.push(
    "  serverSeq: integer('server_seq'),",
    "  state: text('state', { enum: ['pending', 'confirmed', 'quarantined', 'rejected'] }).notNull(),");
  const imports = ['sqliteTable', 'text', ...(columns.some(c => c.includes(': integer(')) ? ['integer'] : []), 'primaryKey'];
  const schema = 'import { ' + imports.join(', ') + " } from 'drizzle-orm/sqlite-core';\n" +
    'export const ' + spec.exportName + " = sqliteTable('" + spec.table + "', {\n" + columns.join('\n') +
    '\n}, table => [primaryKey({ columns: [table.tenantId, table.' + spec.idField + '] })]);\n';
  return { model, schema };
}
