import { useState, useEffect, useRef } from 'react';
import type { Login, Workspace } from './workspace';

function useWorkspaceCleanup(workspace: Workspace | null) {
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(
    () => () => {
      void workspace?.close().catch(() => {});
    },
    [workspace],
  );
  return live;
}

type SelectionOutcome =
  { kind: 'stale' } | { kind: 'open-failed' } | { kind: 'activation-failed' } | { kind: 'ready'; workspace: Workspace };

async function openAndActivate(
  login: Login,
  membership: Login['memberships'][number],
  isCurrent: () => boolean,
): Promise<SelectionOutcome> {
  const result = await login.select(membership);
  if (!result.ok) return isCurrent() ? { kind: 'open-failed' } : { kind: 'stale' };
  if (!isCurrent()) {
    await result.value.close();
    return { kind: 'stale' };
  }
  const activated = login.activate ? await login.activate(result.value) : { ok: true as const, value: undefined };
  if (!isCurrent()) {
    await result.value.close();
    return { kind: 'stale' };
  }
  if (!activated.ok) {
    await result.value.close();
    return { kind: 'activation-failed' };
  }
  return { kind: 'ready', workspace: result.value };
}

export async function closeWorkspace(workspace: Workspace | null) {
  if (!workspace) return null;
  const retained = workspace.unresolvedWork();
  await workspace.close();
  return retained.pending + retained.quarantined > 0
    ? `${String(retained.pending)} pending and ${String(retained.quarantined)} quarantined changes remain saved in encrypted local storage.`
    : '';
}

export async function selectWorkspaceSession(
  membership: Login['memberships'][number],
  state: {
    login: Login | null;
    closing: { current: boolean };
    generation: { current: number };
    live: { current: boolean };
    setBusy: (busy: boolean) => void;
    setError: (error: string) => void;
    setWorkspace: (workspace: Workspace) => void;
  },
) {
  if (state.closing.current) return;
  const generation = ++state.generation.current;
  state.setBusy(true);
  try {
    const owner = state.login;
    if (!owner) return;
    const outcome = await openAndActivate(
      owner,
      membership,
      () => state.live.current && generation === state.generation.current,
    );
    if (outcome.kind === 'stale') return;
    if (outcome.kind === 'ready') {
      state.setWorkspace(outcome.workspace);
      state.setError('');
    } else if (outcome.kind === 'activation-failed') {
      state.setError('Unable to save the selected workspace for offline resume. Try again.');
    } else state.setError('Unable to open encrypted storage. Use a native development build.');
  } catch {
    if (state.live.current && generation === state.generation.current)
      state.setError('Unable to open the workspace. Try again.');
  } finally {
    if (generation === state.generation.current && state.live.current) state.setBusy(false);
  }
}

export function useWorkspaceSession() {
  const [login, setLogin] = useState<Login | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [recoveryRequired, setRecoveryRequired] = useState(false);
  const retrySignOut = useRef(false);
  const selectionGeneration = useRef(0);
  const closing = useRef(false);
  const live = useWorkspaceCleanup(workspace);
  async function select(membership: Login['memberships'][number]) {
    await selectWorkspaceSession(membership, {
      login,
      closing,
      generation: selectionGeneration,
      live,
      setBusy,
      setError,
      setWorkspace: (value) => setWorkspace(value),
    });
  }
  async function close(signOut: boolean) {
    if (closing.current) return;
    closing.current = true;
    const generation = ++selectionGeneration.current;
    retrySignOut.current = signOut;
    login?.invalidate?.();
    setBusy(true);
    try {
      const retainedNotice = await closeWorkspace(workspace);
      if (retainedNotice !== null) setNotice(retainedNotice);
      setWorkspace(null);
      if (signOut) {
        await login?.close();
        setLogin(null);
      }
      setRecoveryRequired(false);
      setError('');
    } catch {
      setRecoveryRequired(true);
      setError('Unable to lock the workspace. Try again.');
    } finally {
      closing.current = false;
      if (generation === selectionGeneration.current) {
        if (live.current) setBusy(false);
      }
    }
  }
  const session = {
    login,
    workspace,
    busy,
    error,
    notice,
    recoveryRequired,
    retryClose: () => close(retrySignOut.current),
    setLogin,
    select,
    close,
  };
  return session;
}
