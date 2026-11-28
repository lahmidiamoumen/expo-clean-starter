export function openWorkspaceDatabase(
  schema: Record<string, unknown>,
  namespace: string,
  options: { protectKey?: boolean } = {},
): never {
  const protection = options.protectKey ? ', device-protected' : '';
  throw new Error(
    'Encrypted offline storage requires a native build (' +
      String(Object.keys(schema).length) +
      ' tables, ' +
      namespace +
      protection +
      ').',
  );
}
