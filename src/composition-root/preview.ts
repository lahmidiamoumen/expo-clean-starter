import { randomUUID } from 'expo-crypto';
import { success, failure } from '../shared/domain/Result';
import type { Access } from '../presentation/workspace';
import { openWorkspace } from './openWorkspace';
import { featureRegistrations } from './featureRegistry.generated';
import { testEncryption } from '../shared/data/database/testEncryption';
export function preview(): Access {
  const namespace = 'preview-' + randomUUID();
  const principal = {
    userId: '10000000-0000-4000-8000-000000000001',
    tenantId: '20000000-0000-4000-8000-000000000001',
    roles: ['owner'],
    permissions: [],
  };
  const features = featureRegistrations.map((registration) => registration.preview(principal));
  return {
    mode: 'preview',
    requiresDeviceUnlock: false,
    unlock: () => Promise.resolve(true),
    start: () => () => {},
    testStorage: testEncryption,
    resume: () => Promise.resolve(failure('unavailable')),
    open: () =>
      Promise.resolve(
        success({
          identity: { userId: '10000000-0000-4000-8000-000000000001' },
          memberships: [{ tenantId: '20000000-0000-4000-8000-000000000001', name: 'Example workspace', role: 'owner' }],
          close: () => Promise.resolve(),
          activate: () => Promise.resolve(success(undefined)),
          invalidate: () => {},
          async select(membership) {
            if (membership.tenantId !== principal.tenantId || !principal.roles.includes(membership.role))
              return failure('storage-unavailable');
            try {
              return success(await openWorkspace(principal, Date.now(), namespace, features));
            } catch {
              return failure('storage-unavailable');
            }
          },
        }),
      ),
  };
}
