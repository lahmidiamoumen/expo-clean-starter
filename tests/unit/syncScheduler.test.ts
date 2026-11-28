const mockAppRemove = jest.fn(),
  mockNetworkRemove = jest.fn();
let mockAppListener: ((state: string) => void) | undefined;
let mockNetworkListener: ((state: { isConnected: boolean }) => void) | undefined;
jest.mock('react-native', () => ({
  AppState: {
    addEventListener: (_: string, listener: typeof mockAppListener) => {
      mockAppListener = listener;
      return { remove: mockAppRemove };
    },
  },
}));
jest.mock('expo-network', () => ({
  addNetworkStateListener: (listener: typeof mockNetworkListener) => {
    mockNetworkListener = listener;
    return { remove: mockNetworkRemove };
  },
}));
import { scheduleSync } from '../../src/shared/data/sync/SyncScheduler';

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
}
beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockAppListener = undefined;
  mockNetworkListener = undefined;
});
afterEach(() => {
  jest.useRealTimers();
});

it('backs off pending work, cancels the planned timer on a foreground trigger and cleans up', async () => {
  const run = jest.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
  const stop = scheduleSync(run, { baseDelayMs: 10, steadyDelayMs: 100, maxDelayMs: 100, random: () => 0.5 });
  await flush();
  expect(run).toHaveBeenCalledTimes(1);
  mockAppListener?.('active');
  await flush();
  expect(run).toHaveBeenCalledTimes(2);
  jest.advanceTimersByTime(99);
  await flush();
  expect(run).toHaveBeenCalledTimes(2);
  jest.advanceTimersByTime(1);
  await flush();
  expect(run).toHaveBeenCalledTimes(3);
  stop();
  expect(mockAppRemove).toHaveBeenCalled();
  expect(mockNetworkRemove).toHaveBeenCalled();
  jest.advanceTimersByTime(1000);
  await flush();
  expect(run).toHaveBeenCalledTimes(3);
});

it('coalesces reconnect requests while a pass is in flight', async () => {
  let release: (() => void) | undefined;
  const run = jest
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          release = () => resolve(true);
        }),
    )
    .mockResolvedValue(true);
  const stop = scheduleSync(run, { steadyDelayMs: 1000 });
  mockNetworkListener?.({ isConnected: true });
  mockAppListener?.('active');
  expect(run).toHaveBeenCalledTimes(1);
  release?.();
  await flush();
  expect(run).toHaveBeenCalledTimes(2);
  stop();
});
