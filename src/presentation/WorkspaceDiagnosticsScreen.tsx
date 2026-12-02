import { useSyncExternalStore } from 'react';
import { Share, ScrollView, Text } from 'react-native';
import type { Workspace } from './workspace';
import { Action } from '../shared/ui/Action';
import { styles } from '../shared/ui/styles';

export function WorkspaceDiagnosticsScreen({ workspace, back }: { workspace: Workspace; back: () => void }) {
  useSyncExternalStore(workspace.appVersionGate.subscribe, workspace.appVersionGate.getSnapshot);
  const report = workspace.diagnostics();
  const compatibility = report.appCompatibility;
  let compatibilityText = 'Version check has not completed.';
  if (compatibility.status === 'not-configured') compatibilityText = 'Version check is not configured.';
  if (compatibility.status === 'unavailable')
    compatibilityText = 'Version metadata is unavailable; cached reads remain available.';
  if (compatibility.status === 'compatible') compatibilityText = `Compatible: ${compatibility.currentVersion}.`;
  if (compatibility.status === 'update-required')
    compatibilityText = `Update required: ${compatibility.currentVersion} is below ${compatibility.minimumVersion}.`;

  return (
    <ScrollView>
      <Text style={styles.heading}>Diagnostics</Text>
      <Text>App version: {report.appVersion}</Text>
      <Text>Local schema: {report.schemaVersion}</Text>
      <Text>Compatibility: {compatibilityText}</Text>
      <Text>Pending uploads: {report.pendingOutbox}</Text>
      <Text>Quarantined uploads: {report.quarantinedOutbox}</Text>
      <Text>Remote key streams: {report.remoteKeyStreams}</Text>
      <Text>Last sync error: {report.lastErrorCode ?? 'none'}</Text>
      {report.sync.map((entry) => (
        <Text key={entry.featureId}>
          {entry.featureId}: {entry.status}
        </Text>
      ))}
      <Action
        label="Share redacted diagnostics"
        run={() => void Share.share({ message: JSON.stringify(report, null, 2) })}
      />
      <Action label="Back" run={back} />
    </ScrollView>
  );
}
