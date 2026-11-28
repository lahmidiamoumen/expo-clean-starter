import { useState } from 'react';
import { FlatList, Text } from 'react-native';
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
  if (active) return <active.View leave={leave} switchWorkspace={switchWorkspace} />;
  return (
    <FlatList
      data={workspace.features}
      keyExtractor={(feature) => feature.id}
      ListHeaderComponent={<Text style={styles.heading}>Installed features</Text>}
      ListEmptyComponent={<Text>No feature is registered yet.</Text>}
      renderItem={({ item }) => <Action label={item.title} run={() => setSelected(item.id)} />}
      ListFooterComponent={
        <>
          <Action
            label="Sync all features"
            run={() => {
              void workspace.synchronize();
            }}
          />
          <Action label="Change workspace" run={switchWorkspace} />
          <Action label="Sign out" run={leave} />
        </>
      }
    />
  );
}
