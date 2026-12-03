import { selectWorkspaceSession } from '../../src/presentation/useWorkspaceSession';
import type { Login } from '../../src/presentation/workspace';
import { workspaceFixture } from '../support/workspace';

it('does not report an open failure after a selection has been superseded', async () => {
  type SelectionResult = Awaited<ReturnType<Login['select']>>;
  let resolveSelection!: (result: SelectionResult) => void;
  let markStarted!: () => void;
  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });
  const login = {
    select: jest.fn(
      () =>
        new Promise<SelectionResult>((resolve) => {
          resolveSelection = resolve;
          markStarted();
        }),
    ),
  } as unknown as Login;
  const generation = { current: 1 };
  const setError = jest.fn();
  const setBusy = jest.fn();
  const selection = selectWorkspaceSession(
    { tenantId: '20000000-0000-4000-8000-000000000001', role: 'owner', name: 'Workspace A' },
    {
      login,
      closing: { current: false },
      generation,
      live: { current: true },
      setBusy,
      setError,
      setWorkspace: jest.fn(),
    },
  );

  await started;
  generation.current = 3;
  resolveSelection({ ok: false, error: 'storage-unavailable' });
  await selection;

  expect(setError).not.toHaveBeenCalled();
  expect(setBusy).toHaveBeenCalledTimes(1);
});

it('closes a workspace that finishes opening after its selection was superseded', async () => {
  type SelectionResult = Awaited<ReturnType<Login['select']>>;
  const { workspace } = workspaceFixture();
  let closeCount = 0;
  const closeWorkspace = workspace.close.bind(workspace);
  workspace.close = () => {
    closeCount += 1;
    return closeWorkspace();
  };
  let activationCount = 0;
  let resolveSelection!: (result: SelectionResult) => void;
  let markStarted!: () => void;
  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });
  const login = {
    select: jest.fn(
      () =>
        new Promise<SelectionResult>((resolve) => {
          resolveSelection = resolve;
          markStarted();
        }),
    ),
    activate: () => {
      activationCount += 1;
      return Promise.resolve({ ok: true, value: undefined });
    },
  } as unknown as Login;
  const generation = { current: 1 };
  const setWorkspace = jest.fn();
  const selection = selectWorkspaceSession(
    { tenantId: '20000000-0000-4000-8000-000000000001', role: 'owner', name: 'Workspace A' },
    {
      login,
      closing: { current: false },
      generation,
      live: { current: true },
      setBusy: jest.fn(),
      setError: jest.fn(),
      setWorkspace,
    },
  );

  await started;
  generation.current = 3;
  resolveSelection({ ok: true, value: workspace });
  await selection;

  expect(closeCount).toBe(1);
  expect(activationCount).toBe(0);
  expect(setWorkspace).not.toHaveBeenCalled();
});

it('closes A once when B supersedes A during activation and never lets A overwrite B', async () => {
  type ActivationResult = Awaited<ReturnType<NonNullable<Login['activate']>>>;
  const first = workspaceFixture();
  const second = workspaceFixture();
  let resolveFirstActivation!: (result: ActivationResult) => void;
  let markActivationStarted!: () => void;
  const activationStarted = new Promise<void>((resolve) => {
    markActivationStarted = resolve;
  });
  const membershipA = { tenantId: '20000000-0000-4000-8000-000000000001', role: 'owner' as const, name: 'A' };
  const membershipB = { tenantId: '20000000-0000-4000-8000-000000000002', role: 'owner' as const, name: 'B' };
  const memberships = [membershipA, membershipB];
  const login: Login = {
    identity: { userId: '10000000-0000-4000-8000-000000000001' },
    memberships,
    select: jest.fn((membership) =>
      Promise.resolve({ ok: true as const, value: membership === membershipA ? first.workspace : second.workspace }),
    ),
    activate: jest.fn((workspace) => {
      if (workspace === first.workspace)
        return new Promise<ActivationResult>((resolve) => {
          resolveFirstActivation = resolve;
          markActivationStarted();
        });
      return Promise.resolve({ ok: true, value: undefined });
    }),
    close: jest.fn().mockResolvedValue(undefined),
  };
  const generation = { current: 0 };
  const setWorkspace = jest.fn();
  const state = {
    login,
    closing: { current: false },
    generation,
    live: { current: true },
    setBusy: jest.fn(),
    setError: jest.fn(),
    setWorkspace,
  };

  const selectionA = selectWorkspaceSession(membershipA, state);
  await activationStarted;
  const selectionB = selectWorkspaceSession(membershipB, state);
  await selectionB;
  resolveFirstActivation({ ok: true, value: undefined });
  await selectionA;

  expect(first.close).toHaveBeenCalledTimes(1);
  expect(second.close).not.toHaveBeenCalled();
  expect(setWorkspace).toHaveBeenCalledTimes(1);
  expect(setWorkspace).toHaveBeenCalledWith(second.workspace);
});
