import type { LocalDatabase } from '../shared/data/database/types';
import type { Principal } from '../modules/tenancy';
import type { WorkspaceFeature } from '../presentation/workspace';
import type { RemoteKeysStore } from '../shared/data/paging/RemoteKeysStore';
import type { PagedStreamCoordinator } from '../shared/data/paging/PagedStreamCoordinator';
import type { RemoteMediator } from '../shared/domain/paging';
import type { TransactionalRemoteMediatorOptions } from '../shared/data/paging/createTransactionalRemoteMediator';
export type FeatureRuntime = WorkspaceFeature;
export interface FeatureContext {
  readonly database: LocalDatabase;
  readonly principal: Principal;
  readonly verifiedAt: number;
  readonly requestSync?: () => void;
  readonly remoteKeys: RemoteKeysStore;
  readonly pagingStreams: PagedStreamCoordinator;
  readonly createRemoteMediator: <T>(options: TransactionalRemoteMediatorOptions<T>) => RemoteMediator;
}
export interface FeatureFactory {
  readonly id: string;
  readonly title: string;
  readonly schema: Record<string, unknown>;
  open(context: FeatureContext): FeatureRuntime;
}
