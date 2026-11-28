import * as SecureStore from 'expo-secure-store';
import { unlockDevice } from '../../src/shared/data/deviceUnlock';
import { prepareWorkspaceKey } from '../../src/shared/data/database/workspaceKey';
jest.mock('../../src/shared/data/deviceUnlock', () => ({ unlockDevice: jest.fn() }));
jest.mock('expo-crypto', () => ({ getRandomBytes: () => new Uint8Array(32).fill(1) }));
jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 7,
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
const values = new Map<string, string>();
beforeEach(() => {
  jest.clearAllMocks();
  values.clear();
  jest.mocked(unlockDevice).mockResolvedValue(true);
  jest.mocked(SecureStore.getItemAsync).mockImplementation((key) => Promise.resolve(values.get(key) ?? null));
  jest.mocked(SecureStore.setItemAsync).mockImplementation((key, value) => {
    values.set(key, value);
    return Promise.resolve();
  });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation((key) => {
    values.delete(key);
    return Promise.resolve();
  });
});
it('reopens a stable device-protected key without binding it to biometric enrollment', async () => {
  const key = 'a'.repeat(64);
  values.set('database-device-key-workspace', key);
  const prepared = await prepareWorkspaceKey('workspace', true);
  expect(prepared.key).toBe(key);
  await prepared.persist();
  expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  expect(SecureStore.getItemAsync).toHaveBeenCalledWith('database-device-key-workspace', {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
});
it('persists a new key only after explicit database validation and destroys its single storage slot', async () => {
  const prepared = await prepareWorkspaceKey('workspace', false);
  expect(prepared.key).toHaveLength(64);
  expect(values.size).toBe(0);
  await prepared.persist();
  expect(values.get('database-device-key-workspace')).toBe(prepared.key);
  expect((await prepareWorkspaceKey('workspace', false)).key).toBe(prepared.key);
  await prepared.destroy();
  expect(values.size).toBe(0);
});
it('does not read keys when unlock is cancelled and surfaces persistence failures', async () => {
  jest.mocked(unlockDevice).mockResolvedValue(false);
  await expect(prepareWorkspaceKey('workspace', true)).rejects.toThrow('authentication required');
  expect(SecureStore.getItemAsync).not.toHaveBeenCalled();
  jest.mocked(unlockDevice).mockResolvedValue(true);
  const prepared = await prepareWorkspaceKey('workspace', true);
  jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('storage unavailable'));
  await expect(prepared.persist()).rejects.toThrow('storage unavailable');
  expect(values.size).toBe(0);
});
it('never overwrites an invalid stored key', async () => {
  values.set('database-device-key-workspace', 'invalid');
  await expect(prepareWorkspaceKey('workspace', true)).rejects.toThrow('Invalid database key');
  expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
});
