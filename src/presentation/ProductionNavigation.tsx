import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { FlatList, Text, View } from 'react-native';
import { Action } from '../shared/ui/button';
import { Banner, EmptyState } from '../shared/ui/feedback';
import { ListRow } from '../shared/ui/row';
import { Screen } from '../shared/ui/screen';
import { UIText, useTheme } from '../shared/ui/theme';
import { useShellSession, ProtectedRoute } from './ShellSession';
import { WorkspaceDiagnosticsScreen } from './WorkspaceDiagnosticsScreen';
import { canShowDiagnostics, getWorkspaceAccessMessage } from './workspacePolicies';

export function FeaturesTabScreen() {
  const { workspace } = useShellSession();
  if (!workspace)
    return (
      <ProtectedRoute>
        <View />
      </ProtectedRoute>
    );
  return <FeaturesWorkspaceScreen workspace={workspace} />;
}

function FeaturesWorkspaceScreen({
  workspace,
}: {
  workspace: NonNullable<ReturnType<typeof useShellSession>['workspace']>;
}) {
  const router = useRouter();
  const subscribeAccess = useCallback((listener: () => void) => workspace.accessState.subscribe(listener), [workspace]);
  const getAccess = useCallback(() => workspace.accessState.getSnapshot(), [workspace]);
  const state = useSyncExternalStore(subscribeAccess, getAccess);
  useSyncExternalStore(workspace.appVersionGate.subscribe, workspace.appVersionGate.getSnapshot);
  const accessMessage = getWorkspaceAccessMessage(state.status);
  const compatibility = workspace.appVersionGate.getSnapshot();
  const unresolved = workspace.unresolvedWork();
  const compatibilityMessage =
    compatibility.status === 'update-required'
      ? `Update required: version ${compatibility.minimumVersion} or later is needed. Sync is paused with ${String(unresolved.pending)} pending uploads and ${String(unresolved.quarantined)} quarantined changes; cached data remains available.`
      : null;

  return (
    <Screen mode="list">
      <FlatList
        data={workspace.features}
        keyExtractor={(feature) => feature.id}
        ListHeaderComponent={
          <View>
            <UIText variant="title">Installed features</UIText>
            {accessMessage ? <Banner message={accessMessage} tone="warning" /> : null}
            {compatibilityMessage ? <Banner message={compatibilityMessage} tone="warning" /> : null}
          </View>
        }
        ListEmptyComponent={<EmptyState title="No feature is registered yet." />}
        renderItem={({ item }) => (
          <ListRow title={item.title} onPress={() => router.push(`/feature/${encodeURIComponent(item.id)}`)} />
        )}
      />
    </Screen>
  );
}

export function FeatureRouteScreen() {
  const router = useRouter();
  const { featureId } = useLocalSearchParams<{ featureId: string | string[] }>();
  const { workspace, close } = useShellSession();
  if (!workspace)
    return (
      <ProtectedRoute>
        <View />
      </ProtectedRoute>
    );
  const id = Array.isArray(featureId) ? '' : featureId;
  const feature = workspace.features.find((candidate) => candidate.id === id);
  if (!feature)
    return (
      <Screen mode="static">
        <Text>Feature unavailable</Text>
        <Action label="Back to features" run={() => router.replace('/(protected)/(tabs)/features')} />
      </Screen>
    );
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(protected)/(tabs)/features');
  };
  return (
    <Screen mode="static">
      <feature.View
        leave={back}
        switchWorkspace={() => void close(false)}
        openEvidenceDetail={(evidenceId) => router.push(`/evidence/${encodeURIComponent(evidenceId)}`)}
      />
    </Screen>
  );
}

export function EvidenceRouteScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string | string[] }>();
  const { workspace } = useShellSession();
  if (!workspace)
    return (
      <ProtectedRoute>
        <View />
      </ProtectedRoute>
    );
  const evidenceId = Array.isArray(id) ? '' : id;
  const feature = workspace.features.find((candidate) => candidate.EvidenceView);
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(protected)/(tabs)/features');
  };
  if (
    !feature?.EvidenceView ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(evidenceId)
  )
    return (
      <Screen mode="static">
        <Text>Evidence unavailable</Text>
        <Action label="Back" run={back} />
      </Screen>
    );
  const EvidenceView = feature.EvidenceView;
  return <EvidenceView key={evidenceId} evidenceId={evidenceId} back={back} />;
}

export function SettingsTabScreen() {
  const { workspace, close } = useShellSession();
  const theme = useTheme();
  const [diagnostics, setDiagnostics] = useState(false);
  if (!workspace)
    return (
      <ProtectedRoute>
        <View />
      </ProtectedRoute>
    );
  if (diagnostics) return <WorkspaceDiagnosticsScreen workspace={workspace} back={() => setDiagnostics(false)} />;
  return (
    <Screen mode="scroll">
      <View style={{ gap: theme.spacing.md }}>
        <UIText variant="title">Settings</UIText>
        <Text style={{ color: theme.colors.textSecondary, fontSize: theme.typography.body }}>Active workspace</Text>
        <Action label="Sync all features" run={() => void workspace.synchronize()} />
        {canShowDiagnostics(workspace) ? <Action label="Diagnostics" run={() => setDiagnostics(true)} /> : null}
        <Action label="Change workspace" run={() => void close(false)} />
        <Action label="Sign out" run={() => void close(true)} />
      </View>
    </Screen>
  );
}
