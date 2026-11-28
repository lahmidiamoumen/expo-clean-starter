const mockHardware: jest.MockedFunction<() => Promise<boolean>> = jest.fn();
const mockEnrolled: jest.MockedFunction<() => Promise<boolean>> = jest.fn();
const mockAuthenticate: jest.MockedFunction<(options: unknown) => Promise<{ success: boolean }>> = jest.fn();
jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: () => mockHardware(), isEnrolledAsync: () => mockEnrolled(),
  authenticateAsync: (options: unknown) => mockAuthenticate(options),
}));
import { unlockDevice } from '../../src/shared/data/deviceUnlock';

beforeEach(() => { jest.clearAllMocks(); mockHardware.mockResolvedValue(true); mockEnrolled.mockResolvedValue(true); });
it('requires an enrolled device authenticator and allows OS fallback', async () => {
  mockAuthenticate.mockResolvedValue({ success: true });
  await expect(unlockDevice()).resolves.toBe(true);
  expect(mockAuthenticate).toHaveBeenCalledWith(expect.objectContaining({ disableDeviceFallback: false }));
});
it('fails closed when device authentication is unavailable or denied', async () => {
  mockHardware.mockResolvedValue(false);
  await expect(unlockDevice()).resolves.toBe(false);
  expect(mockAuthenticate).not.toHaveBeenCalled();
  mockHardware.mockResolvedValue(true); mockEnrolled.mockResolvedValue(true); mockAuthenticate.mockResolvedValue({ success: false });
  await expect(unlockDevice()).resolves.toBe(false);
});
