import { useContext } from 'react';
import { FlatList, ScrollView, Text, View } from 'react-native';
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
  const close = () => void session.close(true);
  function content(provider: NonNullable<typeof access>) {
    if (session.busy) return <Text>Opening or locking workspace…</Text>;
    if (session.workspace)
      return (
        <WorkspaceScreen
          workspace={session.workspace}
          leave={close}
          switchWorkspace={() => void session.close(false)}
        />
      );
    if (session.login) return <WorkspaceChooser session={session} />;
    return (
      <ScrollView keyboardShouldPersistTaps="handled">
        <SignIn access={provider} enter={session.setLogin} />
      </ScrollView>
    );
  }
  return (
    <View style={[styles.page, { flex: 1 }]}>
      <View style={[styles.column, { flex: 1 }]}>
        {session.error && (
          <Text accessibilityRole="alert" style={styles.error}>
            {session.error}
          </Text>
        )}
        {session.notice && <Text accessibilityRole="alert">{session.notice}</Text>}
        {content(access)}
      </View>
    </View>
  );
}

function WorkspaceChooser({ session }: { session: ReturnType<typeof useWorkspaceSession> }) {
  return (
    <FlatList
      data={session.login?.memberships}
      keyExtractor={(item) => item.tenantId}
      ListHeaderComponent={<Text style={styles.heading}>Your workspaces</Text>}
      ListEmptyComponent={<Text>Ask an owner to add your membership.</Text>}
      renderItem={({ item }) => <Action label={item.name + ' · ' + item.role} run={() => void session.select(item)} />}
      ListFooterComponent={<Action label="Sign out" run={() => void session.close(true)} />}
    />
  );
}
