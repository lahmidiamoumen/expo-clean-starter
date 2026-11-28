import * as SecureStore from 'expo-secure-store';
import { unlockDevice } from '../../src/shared/data/deviceUnlock';
import { prepareWorkspaceKey } from '../../src/shared/data/database/workspaceKey';
jest.mock('../../src/shared/data/deviceUnlock', () => ({ unlockDevice: jest.fn() }));
jest.mock('expo-secure-store', () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 7,
  getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
const values = new Map<string, string>();
beforeEach(() => {
  jest.clearAllMocks(); values.clear(); jest.mocked(unlockDevice).mockResolvedValue(true);
  jest.mocked(SecureStore.getItemAsync).mockImplementation(key => Promise.resolve(values.get(key) ?? null));
  jest.mocked(SecureStore.setItemAsync).mockImplementation((key, value) => { values.set(key, value); return Promise.resolve(); });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(key => { values.delete(key); return Promise.resolve(); });
});
it('migrates an existing v1.0 key unchanged after successful database validation', async () => {
  const key = 'a'.repeat(64); values.set('database-key-legacy', key);
  const prepared = await prepareWorkspaceKey('legacy', true);
  expect(prepared.key).toBe(key);
  expect(values.has('database-device-key-legacy')).toBe(false);
  await prepared.persist();
  expect(values.get('database-key-legacy')).toBe(key);
  expect(SecureStore.setItemAsync).toHaveBeenCalledWith('database-device-key-legacy', key,
    { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  await prepared.completeMigration();
  expect(values.has('database-key-legacy')).toBe(false);
  expect((await prepareWorkspaceKey('legacy', true)).key).toBe(key);
});
it('leaves legacy keys intact when opening is cancelled or persistence fails', async () => {
  values.set('database-key-legacy', 'b'.repeat(64));
  jest.mocked(unlockDevice).mockResolvedValue(false);
  await expect(prepareWorkspaceKey('legacy', true)).rejects.toThrow('authentication required');
  expect(values.has('database-key-legacy')).toBe(true);
  jest.mocked(unlockDevice).mockResolvedValue(true);
  const prepared = await prepareWorkspaceKey('legacy', true);
  jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('storage unavailable'));
  await expect(prepared.persist()).rejects.toThrow('storage unavailable');
  expect(values.has('database-key-legacy')).toBe(true);
});
