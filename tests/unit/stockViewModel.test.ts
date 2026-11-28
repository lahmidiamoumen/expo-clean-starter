import { act, renderHook } from '@testing-library/react-native';
import { useStockViewModel } from '../../src/modules/stock/presentation/useStockViewModel';
import { workspaceFixture } from '../support/workspace';
it('keeps its subscription stable, exposes action failures and releases listeners', async () => {
  const { stock } = workspaceFixture();
  const listeners = new Set<() => void>();
  const subscribe = jest.fn((listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  });
  const setPage = jest.fn();
  stock.setPage = setPage;
  stock.subscribe = subscribe;
  const state = stock.snapshot();
  stock.snapshot = () => state;
  const { result, unmount } = await renderHook(() => useStockViewModel(stock));
  await act(async () => {
    await result.current.adjust('item', -1);
  });
  expect(result.current.warning).toContain('Negative');
  expect(subscribe).toHaveBeenCalledTimes(1);
  stock.record = () => Promise.resolve({ ok: false, error: 'read-only' });
  await act(async () => {
    await result.current.adjust('item', 1);
  });
  expect(result.current.error).toBe('read-only');
  result.current.nextPage();
  result.current.previousPage();
  expect(setPage).toHaveBeenCalledWith(1);
  await unmount();
  expect(listeners.size).toBe(0);
});
