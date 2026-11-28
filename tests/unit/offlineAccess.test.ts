import { offlineAccess } from '../../src/modules/tenancy';
it('allows less than 24 hours and locks on clock rollback', () => {
  expect(offlineAccess(100, 101)).toBe('editable');
  expect(offlineAccess(100, 100 + 86400000)).toBe('read-only');
  expect(offlineAccess(100, 99)).toBe('read-only');
});
