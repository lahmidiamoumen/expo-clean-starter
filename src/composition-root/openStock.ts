import type { PrincipalInput } from '../shared/domain/Principal';
import type { RemoteStockSource } from '../modules/stock/data/remote/RemoteStockSource';
import type { Workspace } from '../presentation/workspace';
import { openWorkspace } from './openWorkspace';
import { createStockFeature } from './createStockFeature';

export async function openStock(
  principal: PrincipalInput,
  verifiedAt: number,
  source: RemoteStockSource,
  namespace: string,
): Promise<Workspace> {
  return openWorkspace(principal, verifiedAt, namespace, [createStockFeature(source)]);
}
