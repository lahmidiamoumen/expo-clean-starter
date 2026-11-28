import { createElement } from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { SignIn } from '../../src/presentation/SignIn';
import { HomeScreen } from '../../src/presentation/HomeScreen';
import { AccessContext } from '../../src/presentation/accessContext';
import type { Access, Login } from '../../src/presentation/workspace';
import { workspaceFixture } from '../support/workspace';
function accessFixture() {
  const { workspace, close } = workspaceFixture();
  const signOut = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
  const login: Login = {
    identity: { userId: workspace.principal.userId },
    memberships: [{ tenantId: workspace.principal.tenantId, role: 'owner', name: 'Example' }],
    select: () => Promise.resolve({ ok: true, value: workspace }),
    close: signOut,
  };
  const open = jest
    .fn<ReturnType<Access['open']>, Parameters<Access['open']>>()
    .mockResolvedValue({ ok: true, value: login });
  const access: Access = {
    mode: 'supabase',
    requiresDeviceUnlock: false,
    unlock: () => Promise.resolve(true),
    open,
    start: () => () => {},
    resume: () => Promise.resolve({ ok: false, error: 'unavailable' }),
    testStorage: () => Promise.resolve('Diagnostic'),
  };
  return { access, open, signOut, close };
}
it('shows sign-in and saved-workspace failures without losing the retry action', async () => {
  const { access, open } = accessFixture();
  open.mockResolvedValue({ ok: false, error: 'invalid-credentials' });
  const screen = await render(createElement(SignIn, { access, enter: jest.fn() }));
  await fireEvent.changeText(screen.getByLabelText('Email'), ' user@example.org ');
  await fireEvent.changeText(screen.getByLabelText('Password'), 'secret');
  await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
  expect(open).toHaveBeenCalledWith('user@example.org', 'secret');
  expect(screen.getByText('Check your email and password.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Open saved workspace' }));
  expect(screen.getByText('No saved workspace is available on this device.')).toBeTruthy();
});
it('opens the example workspace and locks it before signing out', async () => {
  const { access, signOut, close } = accessFixture();
  const screen = await render(createElement(AccessContext.Provider, { value: access }, createElement(HomeScreen)));
  await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Example · owner' }));
  expect(screen.getByText('Inventory example')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
  expect(close).toHaveBeenCalled();
  expect(signOut).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
});
it('requires device authentication before rendering protected account data', async () => {
  const { access } = accessFixture();
  const unlock = jest.fn().mockResolvedValue(true);
  const protectedAccess: Access = { ...access, requiresDeviceUnlock: true, unlock };
  const screen = await render(
    createElement(AccessContext.Provider, { value: protectedAccess }, createElement(HomeScreen)),
  );
  expect(screen.getByText('Protected workspace')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Unlock' }));
  expect(unlock).toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
});
