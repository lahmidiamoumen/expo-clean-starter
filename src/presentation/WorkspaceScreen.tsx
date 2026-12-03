import { useCallback, useState, useSyncExternalStore } from 'react';
import { FlatList } from 'react-native';
import type { Workspace, WorkspaceFeature } from './workspace';
import { Action } from '../shared/ui/button';
import { WorkspaceDiagnosticsScreen } from './WorkspaceDiagnosticsScreen';
import { Banner, EmptyState } from '../shared/ui/feedback';
import { ListRow } from '../shared/ui/row';
import { UIText } from '../shared/ui/theme';
import { canShowDiagnostics, getWorkspaceAccessMessage } from './workspacePolicies';

function getCompatibilityMessage(workspace: Workspace) {
  const state = workspace.appVersionGate.getSnapshot();
  if (state.status !== 'update-required') return null;
  const { pending, quarantined } = workspace.unresolvedWork();
  return `Update required: version ${state.minimumVersion} or later is needed. Sync is paused with ${String(pending)} pending uploads and ${String(quarantined)} quarantined changes; cached data remains available.`;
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
        {accessMessage && <Banner message={accessMessage} tone="warning" />}
        {compatibilityMessage && <Banner message={compatibilityMessage} tone="warning" />}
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
          <UIText variant="title">Installed features</UIText>
          {accessMessage && <Banner message={accessMessage} tone="warning" />}
          {compatibilityMessage && <Banner message={compatibilityMessage} tone="warning" />}
        </>
      }
      ListEmptyComponent={<EmptyState title="No feature is registered yet." />}
      renderItem={({ item }) => <ListRow title={item.title} onPress={() => selectFeature(item.id)} />}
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
      accessMessage={getWorkspaceAccessMessage(accessState.status)}
      compatibilityMessage={getCompatibilityMessage(workspace)}
      diagnosticsAllowed={canShowDiagnostics(workspace)}
      showDiagnostics={() => setShowDiagnostics(true)}
      selectFeature={setSelected}
      leave={leave}
      switchWorkspace={switchWorkspace}
    />
  );
}
