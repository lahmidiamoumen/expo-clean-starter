import type { Workspace } from './workspace';
import type { AppVersionState } from '../shared/domain/AppVersionGate';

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

export function getCompatibilityMessage(
  compatibility: AppVersionState,
  unresolvedWork: () => { readonly pending: number; readonly quarantined: number },
) {
  if (compatibility.status !== 'update-required') return null;
  const unresolved = unresolvedWork();
  return `Update required: version ${compatibility.minimumVersion} or later is needed. Sync is paused with ${String(unresolved.pending)} pending uploads and ${String(unresolved.quarantined)} quarantined changes; cached data remains available.`;
}
