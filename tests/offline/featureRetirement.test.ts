import { drizzle } from 'drizzle-orm/expo-sqlite';
import { migrate } from '../../src/shared/data/database/migrate';
import { outbox, remoteKeys, syncMetadata } from '../../src/shared/data/sync/outbox.schema';
import { createTestExpoSqliteClient, openLocal } from '../support/database';

const tenantId = '20000000-0000-4000-8000-000000000001';
const actorId = '10000000-0000-4000-8000-000000000001';
const featureItemId = '30000000-0000-4000-8000-000000000001';
const pendingOperationId = '50000000-0000-4000-8000-000000000001';
const quarantinedOperationId = '50000000-0000-4000-8000-000000000002';
const remoteKeysMigrationId = '0008_rich_senator_kelly';

it('preserves retired feature rows and unresolved outbox records during an upgrade', () => {
  const fixture = openLocal();
  try {
    fixture.native.exec(`DROP TABLE remote_keys; DELETE FROM _local_migrations WHERE id='${remoteKeysMigrationId}';`);
    fixture.native
      .prepare('INSERT INTO stock_items(tenant_id, item_id, name, active) VALUES (?, ?, ?, 1)')
      .run(tenantId, featureItemId, 'Retained feature row');
    const insertOutbox = fixture.native.prepare(
      'INSERT INTO outbox(tenant_id, operation_id, actor_id, payload, state, reason, kind, sequence) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    insertOutbox.run(
      tenantId,
      pendingOperationId,
      actorId,
      '{"value":"pending"}',
      'pending',
      null,
      'stock.adjustment.v1',
      1,
    );
    insertOutbox.run(
      tenantId,
      quarantinedOperationId,
      actorId,
      '{"value":"quarantined"}',
      'quarantined',
      'Needs owner review',
      'stock.adjustment.v1',
      2,
    );

    const client = createTestExpoSqliteClient(fixture.native);
    migrate(client);

    // This schema omits the retired module, like a workspace composed without its factory.
    const remainingRuntimeDatabase = drizzle(client, { schema: { outbox, remoteKeys, syncMetadata } });
    expect(remainingRuntimeDatabase.select().from(outbox).all()).toMatchObject([
      { operationId: pendingOperationId, state: 'pending', reason: null },
      { operationId: quarantinedOperationId, state: 'quarantined', reason: 'Needs owner review' },
    ]);
    expect(fixture.native.prepare('SELECT item_id, name FROM stock_items WHERE tenant_id = ?').all(tenantId)).toEqual([
      { item_id: featureItemId, name: 'Retained feature row' },
    ]);
    expect(fixture.native.prepare('SELECT id FROM _local_migrations WHERE id = ?').get(remoteKeysMigrationId)).toEqual({
      id: remoteKeysMigrationId,
    });
  } finally {
    fixture.close();
  }
});
