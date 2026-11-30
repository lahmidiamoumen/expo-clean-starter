import type { Membership } from '../domain/Membership';

export function canSelectMembership(available: readonly Membership[], requested: Membership) {
  return available.some(
    (membership) => membership.tenantId === requested.tenantId && membership.role === requested.role,
  );
}

export function canResumeWorkspace(sessionUserId: string | null, savedUserId: string) {
  return sessionUserId === savedUserId;
}
