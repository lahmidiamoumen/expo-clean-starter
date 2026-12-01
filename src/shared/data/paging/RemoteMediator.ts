export type RemoteLoadType = 'refresh' | 'append';
export type RemoteInitializeAction = 'refresh' | 'skip';

export interface RemotePageResult {
  readonly endOfPaginationReached: boolean;
  readonly cursorProgressed: boolean;
}

/** Optional server-page lifecycle. Downloaded rows and keys are committed by its adapter. */
export interface RemoteMediator {
  initialize(): RemoteInitializeAction;
  load(type: RemoteLoadType, signal: AbortSignal): Promise<RemotePageResult>;
}
