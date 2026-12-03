import { useSyncExternalStore } from 'react';
import { Share, ScrollView } from 'react-native';
import type { Workspace } from './workspace';
import { Action } from '../shared/ui/button';
import { UIText } from '../shared/ui/theme';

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
      <UIText variant="heading">Diagnostics</UIText>
      <UIText>App version: {report.appVersion}</UIText>
      <UIText>Local schema: {report.schemaVersion}</UIText>
      <UIText>Compatibility: {compatibilityText}</UIText>
      <UIText>Pending uploads: {report.pendingOutbox}</UIText>
      <UIText>Quarantined uploads: {report.quarantinedOutbox}</UIText>
      <UIText>Remote key streams: {report.remoteKeyStreams}</UIText>
      <UIText>Last sync error: {report.lastErrorCode ?? 'none'}</UIText>
      {report.sync.map((entry) => (
        <UIText key={entry.featureId}>
          {entry.featureId}: {entry.status}
        </UIText>
      ))}
      <Action
        label="Share redacted diagnostics"
        run={() => void Share.share({ message: JSON.stringify(report, null, 2) })}
      />
      <Action label="Back" run={back} />
    </ScrollView>
  );
}
