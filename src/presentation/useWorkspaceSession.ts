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

export function useWorkspaceSession() {
  const [login, setLogin] = useState<Login | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const working = useRef(false);
  const live = useWorkspaceCleanup(workspace);
  async function select(membership: Login['memberships'][number]) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      const result = await login?.select(membership);
      if (!live.current) {
        if (result?.ok) await result.value.close();
        return;
      }
      if (result?.ok) {
        setWorkspace(result.value);
        setError('');
      } else setError('Unable to open encrypted storage. Use a native development build.');
    } catch {
      if (live.current) setError('Unable to open the workspace. Try again.');
    } finally {
      working.current = false;
      if (live.current) setBusy(false);
    }
  }
  async function close(signOut: boolean) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      const retained = workspace?.unresolvedWork();
      await workspace?.close();
      if (retained && retained.pending + retained.quarantined > 0) {
        setNotice(
          `${String(retained.pending)} pending and ${String(retained.quarantined)} quarantined changes remain saved in encrypted local storage.`,
        );
      } else setNotice('');
      if (signOut) {
        await login?.close();
        setLogin(null);
      }
      setWorkspace(null);
    } catch {
      setError('Unable to lock the workspace. Try again.');
    } finally {
      working.current = false;
      if (live.current) setBusy(false);
    }
  }
  return { login, workspace, busy, error, notice, setLogin, select, close };
}
