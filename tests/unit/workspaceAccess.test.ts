import { canResumeWorkspace, canSelectMembership } from '../../src/modules/tenancy';

const membership = { tenantId: 'tenant-a', name: 'Workspace A', role: 'owner' as const };

it('allows selecting only a membership returned by the repository', () => {
  expect(canSelectMembership([membership], membership)).toBe(true);
  expect(canSelectMembership([membership], { ...membership, tenantId: 'tenant-b' })).toBe(false);
  expect(canSelectMembership([membership], { ...membership, role: 'staff' })).toBe(false);
});

it('resumes a saved workspace only for the matching authenticated user', () => {
  expect(canResumeWorkspace('user-a', 'user-a')).toBe(true);
  expect(canResumeWorkspace('user-b', 'user-a')).toBe(false);
  expect(canResumeWorkspace(null, 'user-a')).toBe(false);
});
