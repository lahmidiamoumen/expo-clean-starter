export type Role = 'owner' | 'pharmacist' | 'staff';
export interface Membership {
  readonly tenantId: string;
  readonly name: string;
  readonly role: Role;
}
