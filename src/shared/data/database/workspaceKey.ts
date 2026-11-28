import * as SecureStore from 'expo-secure-store';
import { getRandomBytes } from 'expo-crypto';
import { unlockDevice } from '../deviceUnlock';

const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
/** Device-unlocked storage survives biometric enrollment changes; access still requires OS authentication. */
export async function prepareWorkspaceKey(namespace: string, protect: boolean) {
  if (protect && !await unlockDevice()) throw new Error('Device authentication required.');
  const currentName = 'database-device-key-' + namespace, legacyName = 'database-key-' + namespace;
  const current = await SecureStore.getItemAsync(currentName, options);
  const legacy = current === null ? await SecureStore.getItemAsync(legacyName, {
    ...options, authenticationPrompt: 'Unlock existing workspace',
  }) : null;
  const key = current ?? legacy ?? Array.from(getRandomBytes(32), byte => byte.toString(16).padStart(2, '0')).join('');
  if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('Invalid database key.');
  return { key,
    // Call only after SQLite has accepted this key, and before writing any schema/data.
    persist: async () => {
      if (current !== null) return;
      await SecureStore.setItemAsync(currentName, key, options);
      if (await SecureStore.getItemAsync(currentName, options) !== key) throw new Error('Database key persistence failed.');
    },
    completeMigration: () => SecureStore.deleteItemAsync(legacyName),
    destroy: async () => { await SecureStore.deleteItemAsync(currentName); await SecureStore.deleteItemAsync(legacyName); },
  };
}
