import { createElement } from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { InMemoryStockSource } from '../fakes/InMemoryStockSource';
import { EvidenceReviewScreen } from '../../src/modules/stock/presentation/EvidenceReviewScreen';
import { decideStockEvidence } from '../../src/modules/stock/application/use-cases/DecideStockEvidence';
const tenantId = '20000000-0000-4000-8000-000000000001',
  actorId = '10000000-0000-4000-8000-000000000001';
const itemId = '30000000-0000-4000-8000-000000000001',
  operationId = '40000000-0000-4000-8000-000000000001';
async function fixture() {
  const source = new InMemoryStockSource(tenantId, actorId, [{ itemId, name: 'Item', active: true }]);
  await source.submitEvidence(
    { operationId, tenantId, actorId, itemId, delta: -2, recordedAt: 100 },
    'invalid-operation',
  );
  return source;
}
it('discovers evidence in the owner screen and requires confirmation of a final decision', async () => {
  const source = await fixture();
  const screen = await render(createElement(EvidenceReviewScreen, { repository: source, leave: jest.fn() }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Review -2 · Item' }));
  expect(screen.getByText('Quantity change: -2')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Reject recorded movement' }));
  expect((await source.getEvidence(operationId)).ok).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Confirm rejection' }));
  expect(await screen.findByText('No movements need review.')).toBeTruthy();
  const evidence = await source.getEvidence(operationId);
  expect(evidence.ok && evidence.value.outcome).toBe('rejected');
});
it('keeps denied review retryable and enforces immutable outcomes in the use case', async () => {
  const source = await fixture();
  source.ownerAccess = false;
  const screen = await render(createElement(EvidenceReviewScreen, { repository: source, leave: jest.fn() }));
  expect(await screen.findByText('Only workspace owners can review these movements.')).toBeTruthy();
  expect(await decideStockEvidence(source, operationId, 'approved')).toEqual({ ok: false, error: 'access-denied' });
  source.ownerAccess = true;
  await fireEvent.press(screen.getByRole('button', { name: 'Refresh reviews' }));
  expect(await screen.findByRole('button', { name: 'Review -2 · Item' })).toBeTruthy();
  expect((await decideStockEvidence(source, operationId, 'approved')).ok).toBe(true);
  expect((await decideStockEvidence(source, operationId, 'approved')).ok).toBe(true);
  expect(await decideStockEvidence(source, operationId, 'rejected')).toEqual({ ok: false, error: 'invalid-operation' });
});
