import { createElement } from 'react';
import { AppState, Pressable, Text, View, type AppStateStatus } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { Access } from '../../src/presentation/workspace';
import { failure } from '../../src/shared/domain/Result';
import { useDeviceLock } from '../../src/presentation/useDeviceLock';

function DeviceLockHarness({ access }: { access: Access }) {
  const lock = useDeviceLock(access);
  const label = lock.covered ? 'Workspace locked' : lock.unlocked ? 'Workspace unlocked' : 'Protected workspace';
  return createElement(
    View,
    null,
    createElement(Text, null, label),
    createElement(
      Pressable,
      { accessibilityRole: 'button', accessibilityLabel: 'Unlock', onPress: () => void lock.unlock() },
      createElement(Text, null, 'Unlock'),
    ),
  );
}

let change: ((state: AppStateStatus) => void) | undefined;
let now = 1_000_000;
const access: Access = {
  mode: 'supabase',
  requiresDeviceUnlock: true,
  unlock: () => Promise.resolve(true),
  start: () => () => {},
  open: () => Promise.resolve(failure('unavailable')),
  resume: () => Promise.resolve(failure('unavailable')),
  testStorage: () => Promise.resolve(''),
};
beforeEach(() => {
  now = 1_000_000;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
    change = listener;
    return { remove: jest.fn() };
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  change = undefined;
});

it('measures idle time from the first inactive event across subsequent background events', async () => {
  const screen = await render(createElement(DeviceLockHarness, { access }));
  await fireEvent.press(screen.getByRole('button', { name: 'Unlock' }));
  await act(() => {
    change?.('inactive');
  });
  now += 6 * 60 * 1000;
  await act(() => {
    change?.('background');
    change?.('active');
  });
  expect(screen.getByText('Protected workspace')).toBeTruthy();
});

it('requires device authentication when the clock rolls backwards while backgrounded', async () => {
  const screen = await render(createElement(DeviceLockHarness, { access }));
  await fireEvent.press(screen.getByRole('button', { name: 'Unlock' }));
  await act(() => {
    change?.('background');
  });
  now -= 1000;
  await act(() => {
    change?.('active');
  });
  expect(screen.getByText('Protected workspace')).toBeTruthy();
});
