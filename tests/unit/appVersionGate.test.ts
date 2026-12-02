import { AppVersionGate, isVersionAtLeast } from '../../src/shared/domain/AppVersionGate';

it.each([
  ['1.2.0', '1.1.9', true],
  ['1.2.0', '1.2.0', true],
  ['1.2.0', '1.2.1', false],
  ['1.2.0', '2.0.0', false],
])('compares app version %s with minimum %s', (current, minimum, expected) => {
  expect(isVersionAtLeast(current, minimum)).toBe(expected);
});

it('keeps an update requirement when a later version check is offline', async () => {
  const source = {
    minimumVersion: jest.fn().mockResolvedValueOnce('2.0.0').mockRejectedValueOnce(new Error('offline')),
  };
  const gate = new AppVersionGate('1.1.0', source);

  expect(await gate.refresh()).toBe(false);
  expect(gate.getSnapshot()).toEqual({ status: 'update-required', currentVersion: '1.1.0', minimumVersion: '2.0.0' });
  expect(await gate.refresh()).toBe(false);
  expect(gate.getSnapshot()).toEqual({ status: 'update-required', currentVersion: '1.1.0', minimumVersion: '2.0.0' });
});

it('does not block when the initial metadata request is unavailable', async () => {
  const gate = new AppVersionGate('1.1.0', { minimumVersion: jest.fn().mockRejectedValue(new Error('offline')) });

  expect(await gate.refresh()).toBe(true);
  expect(gate.getSnapshot()).toEqual({ status: 'unavailable' });
});

it('treats malformed server versions as unavailable instead of using an invalid comparison', async () => {
  const gate = new AppVersionGate('1.1.0', { minimumVersion: () => Promise.resolve('latest') });

  expect(await gate.refresh()).toBe(true);
  expect(gate.getSnapshot()).toEqual({ status: 'unavailable' });
});

it('notifies subscribers only when the observable gate state changes', async () => {
  let resolveMinimum: ((value: string) => void) | undefined;
  const source = {
    minimumVersion: jest.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveMinimum = resolve;
        }),
    ),
  };
  const gate = new AppVersionGate('1.1.0');
  const listener = jest.fn();
  const unsubscribe = gate.subscribe(listener);
  gate.configure('1.1.0', source);
  gate.configure('1.1.0', source);
  expect(listener).toHaveBeenCalledTimes(1);

  const first = gate.refresh();
  const second = gate.refresh();
  expect(first).toBe(second);
  expect(source.minimumVersion).toHaveBeenCalledTimes(1);
  resolveMinimum?.('1.1.0');
  expect(await first).toBe(true);
  expect(listener).toHaveBeenCalledTimes(2);
  unsubscribe();
  gate.configure('1.2.0', source);
  expect(listener).toHaveBeenCalledTimes(2);
});
