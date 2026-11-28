import * as LocalAuthentication from 'expo-local-authentication';
import { reportError } from './reportError';

export async function unlockDevice() {
  try {
    if ((await LocalAuthentication.getEnrolledLevelAsync()) === LocalAuthentication.SecurityLevel.NONE) return false;
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Unlock protected workspace',
      cancelLabel: 'Cancel',
      disableDeviceFallback: false,
    });
    return result.success;
  } catch {
    reportError('device-lock', 'unlock-failed');
    return false;
  }
}
