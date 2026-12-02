export interface Principal {
  readonly userId: string;
  readonly tenantId: string;
  readonly roles: readonly string[];
  readonly permissions: readonly string[];
}

/** Compatibility input for pre-RBAC workspace records; normalize at composition boundaries. */
export type PrincipalInput = Principal | { readonly userId: string; readonly tenantId: string; readonly role: string };

export function normalizePrincipal(input: PrincipalInput): Principal {
  if ('roles' in input) return input;
  return { userId: input.userId, tenantId: input.tenantId, roles: [input.role], permissions: [] };
}
