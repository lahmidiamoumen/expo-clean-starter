import * as SecureStore from 'expo-secure-store';
import { getRandomBytes } from 'expo-crypto';
import { unlockDevice } from '../deviceUnlock';

const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
/** Keep the key independent of biometric enrollment; authenticate access with the OS. */
export async function prepareWorkspaceKey(namespace: string, protect: boolean) {
  if (protect && !(await unlockDevice())) throw new Error('Device authentication required.');
  const keyName = 'database-device-key-' + namespace;
  const stored = await SecureStore.getItemAsync(keyName, options);
  const key = stored ?? Array.from(getRandomBytes(32), (byte) => byte.toString(16).padStart(2, '0')).join('');
  if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('Invalid database key.');
  return {
    key,
    // SQLite must accept the key before persistence, and persistence must precede any data writes.
    persist: async () => {
      if (stored !== null) return;
      await SecureStore.setItemAsync(keyName, key, options);
      if ((await SecureStore.getItemAsync(keyName, options)) !== key)
        throw new Error('Database key persistence failed.');
    },
    destroy: () => SecureStore.deleteItemAsync(keyName),
  };
}
