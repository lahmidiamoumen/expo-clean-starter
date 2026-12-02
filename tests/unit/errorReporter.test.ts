import { configureErrorReporter, reportError } from '../../src/shared/data/reportError';

it('forwards only the explicit module and failure code to the configured sink', () => {
  const sink = jest.fn();
  configureErrorReporter(sink);
  reportError('sync.scheduler', 'run-failed');
  expect(sink).toHaveBeenCalledWith('sync.scheduler', 'run-failed');
});

it('replaces unknown identifiers so accidental payloads cannot reach telemetry', () => {
  const sink = jest.fn();
  configureErrorReporter(sink);

  reportError('user@example.com', 'password=secret');

  expect(sink).toHaveBeenCalledWith('unknown', 'unknown');
});
