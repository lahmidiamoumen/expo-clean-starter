import { z } from 'zod';
const field = z.strictObject({
  type: z.enum(['uuid', 'string', 'integer', 'boolean']), optional: z.boolean().optional(),
  renamedFrom: z.string().regex(/^[a-zA-Z][a-zA-Z0-9]*$/).optional(),
});
export const entitySchema = z.strictObject({
  name: z.string().regex(/^[A-Z][a-zA-Z0-9]+$/),
  module: z.string().regex(/^[a-z][a-z0-9-]+$/),
  table: z.string().regex(/^[a-z][a-z0-9_]+$/),
  exportName: z.string().regex(/^[a-z][a-zA-Z0-9]+$/),
  behavior: z.enum(['append-only', 'server-owned']),
  idField: z.string(), fields: z.record(z.string().regex(/^[a-z][a-zA-Z0-9]+$/), field),
}).check(z.superRefine((spec, context) => {
  const reserved = ['tenantId', 'operationId', 'actorId', 'serverSeq', 'state'];
  for (const name of Object.keys(spec.fields)) {
    if (reserved.includes(name)) context.addIssue({ code: 'custom', message: 'Reserved system field: ' + name });
  }
  if (spec.behavior === 'append-only' && spec.idField !== 'operationId') {
    context.addIssue({ code: 'custom', message: 'Append-only records use operationId.' });
  }
  if (spec.behavior === 'server-owned' && (spec.fields[spec.idField]?.type !== 'uuid' || spec.fields[spec.idField]?.optional)) {
    context.addIssue({ code: 'custom', message: 'Server-owned records need a required UUID identity field.' });
  }
}));
export type EntitySpec = z.infer<typeof entitySchema>;
export function defineEntity(spec: EntitySpec): EntitySpec { return entitySchema.parse(spec); }
