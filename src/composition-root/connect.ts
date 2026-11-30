import { digestStringAsync, CryptoDigestAlgorithm } from 'expo-crypto';
import { createBackend } from '../shared/data/supabase/client';
import { watchRefresh } from '../shared/data/supabase/refresh';
import { SupabaseAuthRepository } from '../modules/auth/data/SupabaseAuthRepository';
import { SupabaseMembershipRepository } from '../modules/tenancy/data/SupabaseMembershipRepository';
import { tokenStorage } from '../shared/data/supabase/tokenStorage';
import { sessionKey } from '../shared/data/supabase/sessionKey';
import { success, failure } from '../shared/domain/Result';
import type { AuthRepository } from '../modules/auth';
import type { Access, Login, Workspace } from '../presentation/workspace';
import { z } from 'zod';
import { openWorkspace } from './openWorkspace';
import { featureRegistrations } from './featureRegistry.generated';
import { testEncryption } from '../shared/data/database/testEncryption';
import { reportError } from '../shared/data/reportError';
import { unlockDevice } from '../shared/data/deviceUnlock';
import { canResumeWorkspace, canSelectMembership, type Principal } from '../modules/tenancy';

const savedSchema = z.object({
  userId: z.guid(),
  tenantId: z.guid(),
  name: z.string(),
  role: z.enum(['owner', 'pharmacist', 'staff']),
  verifiedAt: z.number().int().nonnegative(),
});
async function selectWorkspace(
  client: ReturnType<typeof createBackend>,
  selection: Principal & { name: string; verifiedAt: number },
  namespace: () => Promise<string>,
) {
  const { name, verifiedAt, ...principal } = selection;
  let workspace: Workspace | undefined;
  try {
    const scope = await namespace();
    const features = featureRegistrations.flatMap((registration) => registration.supabase(client, principal) ?? []);
    workspace = await openWorkspace(principal, verifiedAt, { namespace: scope, protectKey: true }, features);
    await tokenStorage.setItem('last-workspace-' + scope, JSON.stringify({ ...principal, name, verifiedAt }));
    return success(workspace);
  } catch {
    reportError('workspace', 'open-failed');
    await workspace?.close();
    return failure('storage-unavailable' as const);
  }
}
export function connect(url: string, key: string): Access {
  const client = createBackend(url, key);
  const auth: AuthRepository = new SupabaseAuthRepository(client, () => tokenStorage.getItem(sessionKey(url)));
  const memberships = new SupabaseMembershipRepository(client);
  const namespace = () => digestStringAsync(CryptoDigestAlgorithm.SHA256, url);
  const lastKey = async () => 'last-workspace-' + (await namespace());
  function login(userId: string, available: Login['memberships'], verifiedAt: number): Login {
    return {
      identity: { userId },
      memberships: available,
      close: async () => {
        await tokenStorage.removeItem(await lastKey());
        await auth.signOut();
      },
      async select(membership) {
        if (!canSelectMembership(available, membership)) return failure('storage-unavailable');
        const principal = { userId, tenantId: membership.tenantId, role: membership.role };
        return selectWorkspace(client, { ...principal, name: membership.name, verifiedAt }, namespace);
      },
    };
  }
  return {
    mode: 'supabase',
    requiresDeviceUnlock: true,
    unlock: unlockDevice,
    start: () => watchRefresh(client),
    testStorage: testEncryption,
    async open(email, password) {
      const identity = await auth.signIn(email, password);
      if (!identity.ok) return identity;
      const available = await memberships.list();
      if (!available.ok) {
        await auth.signOut();
        return available;
      }
      return success(login(identity.value.userId, available.value, Date.now()));
    },
    async resume() {
      try {
        const raw = await tokenStorage.getItem(await lastKey());
        if (!raw) return failure('unavailable');
        const saved = savedSchema.parse(JSON.parse(raw));
        const session = await auth.session();
        if (!session.ok || !canResumeWorkspace(session.value?.userId ?? null, saved.userId))
          return failure('unavailable');
        return success(
          login(saved.userId, [{ tenantId: saved.tenantId, name: saved.name, role: saved.role }], saved.verifiedAt),
        );
      } catch {
        reportError('workspace', 'resume-failed');
        return failure('unavailable');
      }
    },
  };
}
