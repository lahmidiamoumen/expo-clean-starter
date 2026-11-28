import { configureErrorReporter, reportError } from '../../src/shared/data/reportError';

it('forwards only the explicit module and failure code to the configured sink', () => {
  const sink = jest.fn();
  configureErrorReporter(sink);
  reportError('sync.scheduler', 'run-failed');
  expect(sink).toHaveBeenCalledWith('sync.scheduler', 'run-failed');
});
