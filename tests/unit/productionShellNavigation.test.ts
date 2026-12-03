import { createElement, Fragment } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { fireEvent, screen, testRouter, renderRouter, act } from 'expo-router/testing-library';
import { Action } from '../../src/shared/ui/button';
import { UIText } from '../../src/shared/ui/theme';
import type { Access, Login, Workspace, WorkspaceFeature } from '../../src/presentation/workspace';
import { success } from '../../src/shared/domain/Result';
import { workspaceFixture } from '../support/workspace';

const mockAccess: Omit<Access, 'requiresDeviceUnlock'> & { requiresDeviceUnlock: boolean } = {
  mode: 'supabase',
  requiresDeviceUnlock: false,
  unlock: jest.fn().mockResolvedValue(true),
  start: jest.fn(() => () => {}),
  open: jest.fn(),
  resume: jest.fn(),
  testStorage: jest.fn().mockResolvedValue('Storage is ready.'),
};

jest.mock('../../src/composition-root/container', () => ({ access: mockAccess }));

const evidenceId = '40000000-0000-4000-8000-000000000001';

function createRouteWorkspace(label: string) {
  const fixture = workspaceFixture();
  let closeCount = 0;
  const closeWorkspace = fixture.workspace.close.bind(fixture.workspace);
  fixture.workspace.close = () => {
    closeCount += 1;
    return closeWorkspace();
  };
  const [baseFeature] = fixture.workspace.features;
  if (!baseFeature) throw new Error('Workspace fixture needs one feature.');
  const feature: WorkspaceFeature = {
    ...baseFeature,
    title: label + ' inventory',
    View: ({ openEvidenceDetail, switchWorkspace }) =>
      createElement(
        Fragment,
        null,
        createElement(UIText, null, label + ' feature view'),
        createElement(Action, { label: 'Open evidence', run: () => openEvidenceDetail?.(evidenceId) }),
        createElement(Action, { label: 'Switch workspace', run: switchWorkspace }),
      ),
    EvidenceView: () => createElement(UIText, null, label + ' evidence payload'),
  };
  fixture.workspace.features = [feature];
  return { ...fixture, closeCount: () => closeCount };
}

function setSession(workspaceA: Workspace, workspaceB = workspaceA) {
  const memberships: Login['memberships'] = [
    { tenantId: '20000000-0000-4000-8000-000000000001', role: 'owner', name: 'Workspace A' },
    { tenantId: '20000000-0000-4000-8000-000000000002', role: 'owner', name: 'Workspace B' },
  ];
  let closeLoginCount = 0;
  const login: Login = {
    identity: { userId: '10000000-0000-4000-8000-000000000001' },
    memberships,
    select: jest.fn((membership) =>
      Promise.resolve(success(membership.tenantId === memberships[0]?.tenantId ? workspaceA : workspaceB)),
    ),
    activate: jest.fn().mockResolvedValue(success(undefined)),
    close: () => {
      closeLoginCount += 1;
      return Promise.resolve();
    },
  };
  jest.mocked(mockAccess.open).mockResolvedValue(success(login));
  return { login, closeLoginCount: () => closeLoginCount };
}

async function openWorkspace() {
  await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Workspace A · owner' }));
  await screen.findByText('Installed features');
}

async function openFeature() {
  await fireEvent.press(screen.getByRole('button', { name: 'Workspace A inventory' }));
  await screen.findByText('Workspace A feature view');
}

beforeEach(() => {
  mockAccess.requiresDeviceUnlock = false;
  jest.mocked(mockAccess.unlock).mockResolvedValue(true);
  jest.mocked(mockAccess.open).mockReset();
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('clears protected history after sign-out and workspace switching', async () => {
  const first = createRouteWorkspace('Workspace A');
  const second = createRouteWorkspace('Workspace B');
  const { closeLoginCount } = setSession(first.workspace, second.workspace);
  await renderRouter('./app');
  await openWorkspace();
  await openFeature();
  await testRouter.navigate('/settings');
  await fireEvent.press(screen.getByRole('button', { name: 'Change workspace' }));
  await screen.findByText('Your workspaces');
  await fireEvent.press(screen.getByRole('button', { name: 'Workspace B · owner' }));
  await screen.findByText('Installed features');
  await fireEvent.press(screen.getByRole('button', { name: 'Workspace B inventory' }));
  await screen.findByText('Workspace B feature view');
  await testRouter.back();
  expect(screen.getByText('Workspace B inventory')).toBeTruthy();
  expect(screen.queryByText('Workspace A feature view')).toBeNull();
  await testRouter.navigate('/settings');
  await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
  await screen.findByRole('button', { name: 'Sign in' });
  expect(testRouter.canGoBack()).toBe(false);
  expect(screen.queryByText('Workspace B feature view')).toBeNull();
  expect(closeLoginCount()).toBe(1);
  expect(first.closeCount()).toBeGreaterThan(0);
  expect(second.closeCount()).toBeGreaterThan(0);
}, 15_000);

it('keeps the original caller in history across a temporary lock and hides content from accessibility', async () => {
  mockAccess.requiresDeviceUnlock = true;
  const fixture = createRouteWorkspace('Workspace A');
  setSession(fixture.workspace);
  let stateChange: ((state: AppStateStatus) => void) | undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
    stateChange = listener;
    return { remove: jest.fn() };
  });
  const app = await renderRouter('./app');
  await fireEvent.press(screen.getByRole('button', { name: 'Unlock' }));
  await openWorkspace();
  await openFeature();
  await fireEvent.press(screen.getByRole('button', { name: 'Open evidence' }));
  await screen.findByText('Workspace A evidence payload');
  const detailPath = app.getPathname();

  const backgroundedAt = Date.now();
  await act(() => {
    stateChange?.('background');
    jest.setSystemTime(backgroundedAt + 6 * 60 * 1000);
    stateChange?.('active');
  });
  expect(screen.getByText('Protected workspace')).toBeTruthy();
  expect(screen.queryByText('Workspace A evidence payload')).toBeNull();
  expect(app.getPathname()).toBe(detailPath);
  await fireEvent.press(screen.getByRole('button', { name: 'Unlock' }));
  await screen.findByText('Workspace A evidence payload');
  expect(app.getPathname()).toBe(detailPath);
  await testRouter.back();
  expect(screen.getByText('Workspace A feature view')).toBeTruthy();
});

it('keeps protected content inaccessible until a failed cleanup can be retried', async () => {
  const fixture = createRouteWorkspace('Workspace A');
  fixture.close.mockRejectedValueOnce(new Error('database busy'));
  setSession(fixture.workspace);
  await renderRouter('./app');
  await openWorkspace();
  await openFeature();
  await fireEvent.press(screen.getByRole('button', { name: 'Switch workspace' }));
  await screen.findByRole('button', { name: 'Retry cleanup' });
  expect(screen.queryByText('Workspace A feature view')).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: 'Retry cleanup' }));
  await screen.findByText('Your workspaces');
  expect(testRouter.canGoBack()).toBe(false);
  expect(screen.queryByText('Workspace A feature view')).toBeNull();
  expect(fixture.closeCount()).toBe(3);
});
