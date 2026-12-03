import { closeWorkspace } from '../../src/presentation/useWorkspaceSession';
import { workspaceFixture } from '../support/workspace';

it('preserves the existing notice when retrying after workspace closure', async () => {
  expect(await closeWorkspace(null)).toBeNull();
});

it('reports retained pending and quarantined work when closing a workspace', async () => {
  const { workspace, close } = workspaceFixture();
  workspace.unresolvedWork = () => ({ pending: 2, quarantined: 1 });

  await expect(closeWorkspace(workspace)).resolves.toContain('2 pending and 1 quarantined');
  expect(close).toHaveBeenCalledTimes(1);
});
