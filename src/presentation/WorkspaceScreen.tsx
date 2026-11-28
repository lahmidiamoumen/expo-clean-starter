import { useState } from 'react';
import { Text } from 'react-native';
import type { Workspace } from './workspace';
import { Action } from '../shared/ui/Action';
import { styles } from '../shared/ui/styles';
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
  const active = workspace.features.find((feature) => feature.id === selected);
  if (active)
    return (
      <active.View
        leave={() => {
          leave();
        }}
        switchWorkspace={() => {
          switchWorkspace();
        }}
      />
    );
  return (
    <>
      <Text style={styles.heading}>Installed features</Text>
      <Text style={styles.description}>This shell discovers features registered by the composition root.</Text>
      {workspace.features.length === 0 && <Text>No feature is registered yet. Run pnpm new:feature Name.</Text>}
      {workspace.features.map((feature) => (
        <Action
          key={feature.id}
          label={feature.title}
          run={() => {
            setSelected(feature.id);
          }}
        />
      ))}
      <Action
        label="Sync all features"
        run={() => {
          void workspace.synchronize();
        }}
      />
      <Action label="Change workspace" run={switchWorkspace} />
      <Action label="Sign out" run={leave} />
    </>
  );
}
