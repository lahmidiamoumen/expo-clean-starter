import { getCompatibilityMessage } from '../../src/presentation/workspacePolicies';

it('does not count unresolved work unless an update is required', () => {
  const unresolvedWork = jest.fn(() => ({ pending: 2, quarantined: 1 }));

  expect(getCompatibilityMessage({ status: 'compatible', currentVersion: '1.1.0' }, unresolvedWork)).toBeNull();
  expect(unresolvedWork).not.toHaveBeenCalled();

  expect(
    getCompatibilityMessage(
      { status: 'update-required', currentVersion: '1.1.0', minimumVersion: '2.0.0' },
      unresolvedWork,
    ),
  ).toContain('2 pending uploads and 1 quarantined changes');
  expect(unresolvedWork).toHaveBeenCalledTimes(1);
});
