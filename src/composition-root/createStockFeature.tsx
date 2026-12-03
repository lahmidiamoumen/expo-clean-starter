import { randomUUID } from 'expo-crypto';
import { Share } from 'react-native';
import { stockBalances } from '../modules/stock/data/local/stock.schema';
import { StockLocalStore } from '../modules/stock/data/local/StockLocalStore';
import { OfflineFirstStockRepository } from '../modules/stock/data/OfflineFirstStockRepository';
import { StockSyncEngine } from '../modules/stock/data/sync/StockSyncEngine';
import type { RemoteStockSource } from '../modules/stock/data/remote/RemoteStockSource';
import { EvidenceDetailScreen, StockScreen } from '../modules/stock/ui';
import { stockMovements } from '../modules/stock/data/local/StockAdjustment.schema.generated';
import { stockItems } from '../modules/stock/data/local/CatalogItem.schema.generated';
import type { FeatureFactory } from './features';
import { stockFeatureId } from '../modules/stock/data/stockProtocol';
import type { EvidenceReviewRepository } from '../modules/stock';

export function createStockFeature(
  source: RemoteStockSource,
  evidenceReview?: EvidenceReviewRepository,
): FeatureFactory {
  return {
    id: stockFeatureId,
    title: 'Inventory example',
    schema: { stockMovements, stockItems, stockBalances },
    open({ database, principal, verifiedAt, requestSync, accessState }) {
      const store = new StockLocalStore(database, principal.tenantId);
      store.initialize(verifiedAt);
      const repository = new OfflineFirstStockRepository(store, principal, randomUUID, { requestSync, accessState });
      const engine = new StockSyncEngine(store, source, undefined, { accessState });
      const review = async () => {
        await Share.share({
          title: 'Rejected evidence references',
          message: JSON.stringify(
            {
              tenantId: principal.tenantId,
              operations: store
                .reviewReport()
                .map((row) => ({ evidenceId: row.evidenceId, operationId: row.operationId, reason: row.reason })),
            },
            null,
            2,
          ),
        });
      };
      return {
        id: stockFeatureId,
        title: 'Inventory example',
        ...(evidenceReview
          ? {
              EvidenceView: ({ evidenceId, back }: { evidenceId: string; back: () => void }) => (
                <EvidenceDetailScreen repository={evidenceReview} evidenceId={evidenceId} back={back} />
              ),
            }
          : {}),
        synchronize: async () => {
          return engine.synchronize();
        },
        close: async () => {
          repository.close();
          await engine.stop();
        },
        View: (props) => (
          <StockScreen
            stock={repository}
            sync={() => {
              requestSync?.();
              return Promise.resolve();
            }}
            review={review}
            evidenceReview={principal.roles.includes('owner') ? evidenceReview : undefined}
            {...props}
            openEvidenceDetail={principal.roles.includes('owner') ? props.openEvidenceDetail : undefined}
          />
        ),
      };
    },
  };
}
