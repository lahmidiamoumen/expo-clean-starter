import { useCallback, useState, useSyncExternalStore } from 'react';
import { FlatList, Text } from 'react-native';
import type { Workspace, WorkspaceFeature } from './workspace';
import { Action } from '../shared/ui/Action';
import { styles } from '../shared/ui/styles';
import { WorkspaceDiagnosticsScreen } from './WorkspaceDiagnosticsScreen';

function getAccessMessage(status: string) {
  if (status === 'reauth_required')
    return 'Sign in again to sync. Cached data remains available and new changes are paused.';
  if (status === 'revoked')
    return 'Workspace access is no longer valid. Cached data remains available and new changes are paused.';
  return null;
}

function getCompatibilityMessage(workspace: Workspace) {
  const state = workspace.appVersionGate.getSnapshot();
  if (state.status !== 'update-required') return null;
  const { pending, quarantined } = workspace.unresolvedWork();
  return `Update required: version ${state.minimumVersion} or later is needed. Sync is paused with ${String(pending)} pending uploads and ${String(quarantined)} quarantined changes; cached data remains available.`;
}

function canShowDiagnostics(workspace: Workspace) {
  return (
    __DEV__ ||
    process.env.EXPO_PUBLIC_APP_ENV === 'staging' ||
    workspace.principal.roles.includes('support') ||
    workspace.principal.permissions.includes('support:diagnostics')
  );
}

function WorkspaceContent({
  workspace,
  active,
  accessMessage,
  compatibilityMessage,
  diagnosticsAllowed,
  showDiagnostics,
  selectFeature,
  leave,
  switchWorkspace,
}: {
  workspace: Workspace;
  active: WorkspaceFeature | undefined;
  accessMessage: string | null;
  compatibilityMessage: string | null;
  diagnosticsAllowed: boolean;
  showDiagnostics: () => void;
  selectFeature: (id: string) => void;
  leave: () => void;
  switchWorkspace: () => void;
}) {
  const diagnosticsAction = diagnosticsAllowed ? <Action label="Diagnostics" run={showDiagnostics} /> : null;
  if (active)
    return (
      <>
        {accessMessage && <Text accessibilityRole="alert">{accessMessage}</Text>}
        {compatibilityMessage && <Text accessibilityRole="alert">{compatibilityMessage}</Text>}
        {diagnosticsAction}
        <active.View leave={leave} switchWorkspace={switchWorkspace} />
      </>
    );
  return (
    <FlatList
      data={workspace.features}
      keyExtractor={(feature) => feature.id}
      ListHeaderComponent={
        <>
          <Text style={styles.heading}>Installed features</Text>
          {accessMessage && <Text accessibilityRole="alert">{accessMessage}</Text>}
          {compatibilityMessage && <Text accessibilityRole="alert">{compatibilityMessage}</Text>}
        </>
      }
      ListEmptyComponent={<Text>No feature is registered yet.</Text>}
      renderItem={({ item }) => <Action label={item.title} run={() => selectFeature(item.id)} />}
      ListFooterComponent={
        <>
          <Action label="Sync all features" run={() => void workspace.synchronize()} />
          {diagnosticsAction}
          <Action label="Change workspace" run={switchWorkspace} />
          <Action label="Sign out" run={leave} />
        </>
      }
    />
  );
}

export function WorkspaceScreen({
  workspace,
  leave,
  switchWorkspace,
}: {
  workspace: Workspace;
  leave: () => void;
  switchWorkspace: () => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const subscribe = useCallback(
    (listener: () => void) => workspace.accessState.subscribe(listener),
    [workspace.accessState],
  );
  const getSnapshot = useCallback(() => workspace.accessState.getSnapshot(), [workspace.accessState]);
  const accessState = useSyncExternalStore(subscribe, getSnapshot);
  useSyncExternalStore(workspace.appVersionGate.subscribe, workspace.appVersionGate.getSnapshot);
  const active = workspace.features.find((feature) => feature.id === selected);

  if (showDiagnostics)
    return <WorkspaceDiagnosticsScreen workspace={workspace} back={() => setShowDiagnostics(false)} />;
  return (
    <WorkspaceContent
      workspace={workspace}
      active={active}
      accessMessage={getAccessMessage(accessState.status)}
      compatibilityMessage={getCompatibilityMessage(workspace)}
      diagnosticsAllowed={canShowDiagnostics(workspace)}
      showDiagnostics={() => setShowDiagnostics(true)}
      selectFeature={setSelected}
      leave={leave}
      switchWorkspace={switchWorkspace}
    />
  );
}
