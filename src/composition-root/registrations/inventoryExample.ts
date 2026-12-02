import { InMemoryStockSource } from '../../modules/stock/data/remote/InMemoryStockSource';
import { SupabaseStockSource } from '../../modules/stock/data/remote/SupabaseStockSource';
import { createStockFeature } from '../createStockFeature';
import type { FeatureRegistration } from '../featureRegistration';
import { stockFeatureId } from '../../modules/stock/data/stockProtocol';
export const inventoryExampleRegistration: FeatureRegistration = {
  id: stockFeatureId,
  preview: (principal) => {
    const source = new InMemoryStockSource(principal.tenantId, principal.userId, [
      { itemId: '30000000-0000-4000-8000-000000000001', name: 'Example item', active: true },
    ]);
    source.ownerAccess = principal.roles.includes('owner');
    return createStockFeature(source, source);
  },
  supabase: (client, principal) => {
    const source = new SupabaseStockSource(client, principal.tenantId);
    return createStockFeature(source, source);
  },
};
