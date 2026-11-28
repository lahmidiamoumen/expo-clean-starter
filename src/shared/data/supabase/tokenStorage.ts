import * as SecureStore from 'expo-secure-store';
import { randomUUID } from 'expo-crypto';
import { chunkedStorage } from './chunkedStorage';

export const tokenStorage = chunkedStorage(
  {
    getItem: (key: string) => SecureStore.getItemAsync(key),
    setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
    removeItem: (key: string) => SecureStore.deleteItemAsync(key),
  },
  randomUUID,
);
