import { AccessStateSignal } from '../../src/shared/domain/AccessState';
import { normalizePrincipal } from '../../src/shared/domain/Principal';

it('publishes access changes and never reactivates a compromised session', () => {
  const access = new AccessStateSignal();
  const listener = jest.fn();
  const unsubscribe = access.subscribe(listener);

  expect(access.getSnapshot()).toEqual({ status: 'active' });
  access.report({ status: 'active' });
  expect(listener).not.toHaveBeenCalled();
  access.report({ status: 'reauth_required', reason: 'session-expired' });
  access.report({ status: 'reauth_required', reason: 'session-expired' });
  expect(access.getSnapshot()).toEqual({ status: 'reauth_required', reason: 'session-expired' });
  access.report({ status: 'active' });
  expect(access.getSnapshot()).toEqual({ status: 'reauth_required', reason: 'session-expired' });
  access.report({ status: 'revoked', reason: 'access-denied' });
  expect(access.getSnapshot()).toEqual({ status: 'revoked', reason: 'access-denied' });
  access.report({ status: 'active' });
  expect(listener).toHaveBeenCalledTimes(2);

  unsubscribe();
  access.report({ status: 'revoked', reason: 'membership-removed' });
  expect(listener).toHaveBeenCalledTimes(2);
});

it('keeps Principal provider-neutral and normalizes older role records at the boundary', () => {
  expect(normalizePrincipal({ userId: 'user', tenantId: 'tenant', role: 'member' })).toEqual({
    userId: 'user',
    tenantId: 'tenant',
    roles: ['member'],
    permissions: [],
  });
  const principal = { userId: 'user', tenantId: 'tenant', roles: ['member'], permissions: ['write'] };
  expect(normalizePrincipal(principal)).toBe(principal);
});
