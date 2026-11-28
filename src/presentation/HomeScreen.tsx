import { useContext, useState, useEffect, useRef } from 'react';
import { AppState, ScrollView, Text, View } from 'react-native';
import type { Login, Workspace } from './workspace';
import { AccessContext } from './accessContext';
import { SignIn } from './SignIn';
import { WorkspaceScreen } from './WorkspaceScreen';
import { Action } from '../shared/ui/Action';
import { styles } from '../shared/ui/styles';

export function HomeScreen() {
  const access = useContext(AccessContext);
  const [login, setLogin] = useState<Login | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [busy, setBusy] = useState(false);
  const [unlocked, setUnlocked] = useState(!access?.requiresDeviceUnlock);
  const [covered, setCovered] = useState(false);
  const working = useRef(false), live = useRef(true);
  const backgroundAt = useRef<number | null>(null);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const [error, setError] = useState('');
  useEffect(() => () => { void workspace?.close().catch(() => {}); }, [workspace]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') { backgroundAt.current ??= Date.now(); setCovered(true); return; }
      const elapsed = backgroundAt.current === null ? 0 : Date.now() - backgroundAt.current;
      backgroundAt.current = null; setCovered(false);
      if ((elapsed < 0 || elapsed >= 5 * 60 * 1000) && access?.requiresDeviceUnlock) setUnlocked(false);
    });
    return () => { subscription.remove(); };
  }, [access]);
  if (!access) throw new Error('Missing access provider.');
  const currentAccess = access;
  async function unlock() { setBusy(true); try { setUnlocked(await currentAccess.unlock()); } finally { setBusy(false); } }
  if (covered) return <View style={styles.page}><Text style={styles.heading}>Workspace locked</Text></View>;
  if (!unlocked) return <View style={styles.page}><Text style={styles.heading}>Protected workspace</Text>
    <Text style={styles.description}>Use your device authentication to continue.</Text>
    <Action label={busy ? 'Unlocking…' : 'Unlock'} disabled={busy} run={() => { void unlock(); }} /></View>;
  async function select(membership: Login['memberships'][number]) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      const result = await login?.select(membership);
      if (!live.current) { if (result?.ok) await result.value.close(); return; }
      if (result?.ok) { setWorkspace(result.value); setError(''); }
      else setError('Unable to open encrypted storage. Use a native development build.');
    } catch { if (live.current) setError('Unable to open the workspace. Try again.'); }
    finally { working.current = false; if (live.current) setBusy(false); }
  }
  async function close(signOut: boolean) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try { await workspace?.close(); if (signOut) { await login?.close(); setLogin(null); } setWorkspace(null); }
    catch { setError('Unable to lock the workspace. Try again.'); }
    finally { working.current = false; if (live.current) setBusy(false); }
  }
  return <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
    <View style={styles.column}>
      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {busy ? <Text>Opening or locking workspace…</Text>
        : workspace ? <WorkspaceScreen workspace={workspace}
            leave={() => { void close(true); }} switchWorkspace={() => { void close(false); }} />
          : !login ? <SignIn access={access} enter={setLogin} />
            : <>
              <Text style={styles.heading}>Your workspaces</Text>
              {login.memberships.length === 0 && <Text>Ask an owner to add your membership.</Text>}
              {login.memberships.map(m => <Action key={m.tenantId} label={m.name + ' · ' + m.role}
                run={() => { void select(m); }} />)}
              <Action label="Sign out" run={() => { void close(true); }} />
            </>}
    </View>
  </ScrollView>;
}
