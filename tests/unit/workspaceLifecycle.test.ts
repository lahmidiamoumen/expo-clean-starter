import { connect } from '../../src/composition-root/connect';
import { openWorkspace } from '../../src/composition-root/openWorkspace';
import { tokenStorage } from '../../src/shared/data/supabase/tokenStorage';
import { workspaceFixture } from '../support/workspace';
const mockSignIn = jest.fn(),
  mockSession = jest.fn(),
  mockSignOut = jest.fn(),
  mockMemberships = jest.fn();
jest.mock('../../src/modules/auth/data/SupabaseAuthRepository', () => ({
  SupabaseAuthRepository: jest.fn(() => ({ signIn: mockSignIn, session: mockSession, signOut: mockSignOut })),
}));
jest.mock('../../src/modules/tenancy/data/SupabaseMembershipRepository', () => ({
  SupabaseMembershipRepository: jest.fn(() => ({ list: mockMemberships })),
}));
jest.mock('../../src/shared/data/supabase/client', () => ({ createBackend: jest.fn(() => ({})) }));
jest.mock('../../src/shared/data/supabase/refresh', () => ({ watchRefresh: jest.fn(() => jest.fn()) }));
jest.mock('../../src/shared/data/supabase/tokenStorage', () => ({
  tokenStorage: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() },
}));
jest.mock('../../src/shared/data/database/testEncryption', () => ({ testEncryption: jest.fn() }));
jest.mock('../../src/composition-root/openWorkspace', () => ({ openWorkspace: jest.fn() }));
const userId = '10000000-0000-4000-8000-000000000001',
  tenantId = '20000000-0000-4000-8000-000000000001';
const membership = { tenantId, role: 'owner' as const, name: 'Example' };
beforeEach(() => {
  jest.clearAllMocks();
  mockSignIn.mockResolvedValue({ ok: true, value: { userId } });
  mockSession.mockResolvedValue({ ok: true, value: { userId } });
  mockMemberships.mockResolvedValue({ ok: true, value: [membership] });
  jest.mocked(tokenStorage.setItem).mockResolvedValue(undefined);
});
it('requires verified memberships, refuses invented membership and closes a failed selection', async () => {
  const access = connect('https://example.org', 'key');
  const opened = await access.open('user', 'secret');
  if (!opened.ok) throw new Error('Expected login');
  expect((await opened.value.select({ ...membership, tenantId: userId })).ok).toBe(false);
  const { close, workspace } = workspaceFixture();
  jest.mocked(openWorkspace).mockResolvedValue(workspace);
  jest.mocked(tokenStorage.setItem).mockRejectedValueOnce(new Error('storage failure'));
  expect((await opened.value.select(membership)).ok).toBe(false);
  expect(close).toHaveBeenCalledTimes(1);
  expect((await opened.value.select(membership)).ok).toBe(true);
  await opened.value.close();
  expect(tokenStorage.removeItem).toHaveBeenCalled();
  expect(mockSignOut).toHaveBeenCalled();
});
it('preserves the original verification time when resuming offline', async () => {
  jest.mocked(tokenStorage.getItem).mockResolvedValue(JSON.stringify({ ...membership, userId, verifiedAt: 123 }));
  const resumed = await connect('https://example.org', 'key').resume();
  if (!resumed.ok) throw new Error('Expected saved workspace');
  await resumed.value.select(membership);
  expect(openWorkspace).toHaveBeenCalledWith(
    expect.objectContaining({ userId, tenantId }),
    123,
    { namespace: expect.any(String) as unknown, protectKey: true },
    expect.any(Array),
  );
});
it('handles missing, corrupt, denied and failed-login states', async () => {
  const access = connect('https://example.org', 'key');
  for (const value of [null, '{broken']) {
    jest.mocked(tokenStorage.getItem).mockResolvedValue(value);
    expect((await access.resume()).ok).toBe(false);
  }
  mockSignIn.mockResolvedValue({ ok: false, error: 'invalid-credentials' });
  expect((await access.open('', '')).ok).toBe(false);
  mockSignIn.mockResolvedValue({ ok: true, value: { userId } });
  mockMemberships.mockResolvedValue({ ok: false, error: 'unavailable' });
  expect((await access.open('', '')).ok).toBe(false);
  expect(mockSignOut).toHaveBeenCalled();
});
it('does not resume a saved principal without the matching authenticated session', async () => {
  jest.mocked(tokenStorage.getItem).mockResolvedValue(JSON.stringify({ ...membership, userId, verifiedAt: 123 }));
  mockSession.mockResolvedValue({ ok: true, value: null });
  expect((await connect('https://example.org', 'key').resume()).ok).toBe(false);
  mockSession.mockResolvedValue({ ok: true, value: { userId: tenantId } });
  expect((await connect('https://example.org', 'key').resume()).ok).toBe(false);
});
