import type { Workspace } from './workspace';

export function canShowDiagnostics(workspace: Workspace) {
  return (
    __DEV__ ||
    process.env.EXPO_PUBLIC_APP_ENV === 'staging' ||
    workspace.principal.roles.includes('support') ||
    workspace.principal.permissions.includes('support:diagnostics')
  );
}

export function getWorkspaceAccessMessage(status: string) {
  if (status === 'reauth_required')
    return 'Sign in again to sync. Cached data remains available and new changes are paused.';
  if (status === 'revoked')
    return 'Workspace access is no longer valid. Cached data remains available and new changes are paused.';
  return null;
}
