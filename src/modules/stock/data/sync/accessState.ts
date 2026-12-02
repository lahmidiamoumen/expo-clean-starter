import type { AccessStateReporter } from '../../../../shared/domain/AccessState';
import type { SyncError } from '../../domain/errors';

export type SyncState = 'idle' | 'pending' | 'reauth_required' | 'access_revoked' | 'revoked';

export function reportStockAccessError(accessState: AccessStateReporter | undefined, error: SyncError) {
  if (error === 'session-expired') accessState?.report({ status: 'reauth_required', reason: error });
  else if (error === 'access-denied') accessState?.report({ status: 'revoked', reason: error });
}

export async function recoverStockAccess(
  accessState: AccessStateReporter | undefined,
  savedStatus: string,
  retryEvidence: () => Promise<boolean>,
  currentState: () => SyncState,
): Promise<SyncState | null> {
  const access = accessState?.getSnapshot().status;
  if (access === 'reauth_required') return 'reauth_required';
  if (access !== 'revoked') return null;
  if (!savedStatus.startsWith('revoked-evidence')) return 'access_revoked';
  await retryEvidence();
  return currentState();
}
