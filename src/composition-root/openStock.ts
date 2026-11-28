import type { Principal } from '../modules/tenancy';
import type { RemoteStockSource } from '../modules/stock/data/remote/RemoteStockSource';
import type { Workspace } from '../presentation/workspace';
import { openWorkspace } from './openWorkspace';
import { createStockFeature } from './createStockFeature';

export async function openStock(
  principal: Principal,
  verifiedAt: number,
  source: RemoteStockSource,
  namespace: string,
): Promise<Workspace> {
  return openWorkspace(principal, verifiedAt, namespace, [createStockFeature(source)]);
}
