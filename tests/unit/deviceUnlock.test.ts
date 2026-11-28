const mockLevel: jest.MockedFunction<() => Promise<number>> = jest.fn();
const mockAuthenticate: jest.MockedFunction<(options: unknown) => Promise<{ success: boolean }>> = jest.fn();
jest.mock('expo-local-authentication', () => ({
  SecurityLevel: { NONE: 0, SECRET: 1, BIOMETRIC_STRONG: 3 },
  getEnrolledLevelAsync: () => mockLevel(),
  authenticateAsync: (options: unknown) => mockAuthenticate(options),
}));
import { unlockDevice } from '../../src/shared/data/deviceUnlock';

beforeEach(() => {
  jest.clearAllMocks();
  mockLevel.mockResolvedValue(1);
});
it('accepts a device PIN or passcode without requiring biometric hardware', async () => {
  mockAuthenticate.mockResolvedValue({ success: true });
  await expect(unlockDevice()).resolves.toBe(true);
  expect(mockAuthenticate).toHaveBeenCalledWith(expect.objectContaining({ disableDeviceFallback: false }));
});
it('fails closed when device authentication is unavailable or denied', async () => {
  mockLevel.mockResolvedValue(0);
  await expect(unlockDevice()).resolves.toBe(false);
  expect(mockAuthenticate).not.toHaveBeenCalled();
  mockLevel.mockResolvedValue(3);
  mockAuthenticate.mockResolvedValue({ success: false });
  await expect(unlockDevice()).resolves.toBe(false);
});
