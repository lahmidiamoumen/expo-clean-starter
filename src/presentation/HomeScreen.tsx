import { useContext } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { AccessContext } from './accessContext';
import { SignIn } from './SignIn';
import { WorkspaceScreen } from './WorkspaceScreen';
import { useDeviceLock } from './useDeviceLock';
import { useWorkspaceSession } from './useWorkspaceSession';
import { Action } from '../shared/ui/Action';
import { styles } from '../shared/ui/styles';

export function HomeScreen() {
  const access = useContext(AccessContext);
  const session = useWorkspaceSession();
  const lock = useDeviceLock(access);
  if (!access) throw new Error('Missing access provider.');
  if (lock.covered)
    return (
      <View style={styles.page}>
        <Text style={styles.heading}>Workspace locked</Text>
      </View>
    );
  if (!lock.unlocked)
    return (
      <View style={styles.page}>
        <Text style={styles.heading}>Protected workspace</Text>
        <Text style={styles.description}>Use your device authentication to continue.</Text>
        <Action label={lock.busy ? 'Unlocking…' : 'Unlock'} disabled={lock.busy} run={() => void lock.unlock()} />
      </View>
    );
  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <View style={styles.column}>
        {session.error && (
          <Text accessibilityRole="alert" style={styles.error}>
            {session.error}
          </Text>
        )}
        {session.busy ? (
          <Text>Opening or locking workspace…</Text>
        ) : session.workspace ? (
          <WorkspaceScreen
            workspace={session.workspace}
            leave={() => void session.close(true)}
            switchWorkspace={() => void session.close(false)}
          />
        ) : !session.login ? (
          <SignIn access={access} enter={session.setLogin} />
        ) : (
          <WorkspaceChooser session={session} />
        )}
      </View>
    </ScrollView>
  );
}

function WorkspaceChooser({ session }: { session: ReturnType<typeof useWorkspaceSession> }) {
  return (
    <>
      <Text style={styles.heading}>Your workspaces</Text>
      {session.login?.memberships.length === 0 && <Text>Ask an owner to add your membership.</Text>}
      {session.login?.memberships.map((membership) => (
        <Action
          key={membership.tenantId}
          label={membership.name + ' · ' + membership.role}
          run={() => void session.select(membership)}
        />
      ))}
      <Action label="Sign out" run={() => void session.close(true)} />
    </>
  );
}
