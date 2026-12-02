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
import { canResumeWorkspace, canSelectMembership, type Role } from '../modules/tenancy';
import type { Principal } from '../shared/domain/Principal';
import Constants from 'expo-constants';
import type { FeatureFactory } from './features';

function versionGuardedFactories(
  factories: readonly FeatureFactory[],
  appVersion: string,
  minimumVersionSource: { minimumVersion(): Promise<string> },
) {
  return factories.map((factory) => ({
    ...factory,
    open(context: Parameters<FeatureFactory['open']>[0]) {
      context.appVersionGate.configure(appVersion, minimumVersionSource);
      return factory.open(context);
    },
  }));
}

const savedSchema = z.object({
  userId: z.guid(),
  tenantId: z.guid(),
  name: z.string(),
  role: z.enum(['owner', 'pharmacist', 'staff']),
  roles: z.array(z.string()).optional(),
  permissions: z.array(z.string()).optional(),
  verifiedAt: z.number().int().nonnegative(),
});
async function selectWorkspace(
  client: ReturnType<typeof createBackend>,
  selection: Principal & { name: string; role: Role; verifiedAt: number },
  namespace: () => Promise<string>,
) {
  const { name, role, verifiedAt, ...principal } = selection;
  let workspace: Workspace | undefined;
  try {
    const scope = await namespace();
    const features = featureRegistrations.flatMap((registration) => registration.supabase(client, principal) ?? []);
    const minimumVersionSource = {
      async minimumVersion() {
        const { data, error } = await client.rpc('get_minimum_app_version');
        if (error || typeof data !== 'string') throw new Error('Compatibility metadata is unavailable.');
        return data;
      },
    };
    workspace = await openWorkspace(
      principal,
      verifiedAt,
      { namespace: scope, protectKey: true },
      versionGuardedFactories(features, Constants.expoConfig?.version ?? '0.0.0', minimumVersionSource),
    );
    await tokenStorage.setItem('last-workspace-' + scope, JSON.stringify({ ...principal, name, role, verifiedAt }));
    return success(workspace);
  } catch {
    reportError('workspace', 'open-failed');
    await workspace?.close();
    return failure('storage-unavailable' as const);
  }
}

interface LoginOptions {
  client: ReturnType<typeof createBackend>;
  auth: AuthRepository;
  namespace: () => Promise<string>;
  lastKey: () => Promise<string>;
  userId: string;
  memberships: Login['memberships'];
  verifiedAt: number;
  savedClaims?: { tenantId: string; roles: readonly string[]; permissions: readonly string[] };
}

function createLogin(options: LoginOptions): Login {
  const { client, auth, namespace, lastKey, userId, memberships, verifiedAt, savedClaims } = options;
  return {
    identity: { userId },
    memberships,
    close: async () => {
      await tokenStorage.removeItem(await lastKey());
      await auth.signOut();
    },
    async select(membership) {
      if (!canSelectMembership(memberships, membership)) return failure('storage-unavailable');
      const principal = {
        userId,
        tenantId: membership.tenantId,
        roles: savedClaims?.tenantId === membership.tenantId ? savedClaims.roles : [membership.role],
        permissions: savedClaims?.tenantId === membership.tenantId ? savedClaims.permissions : [],
      };
      return selectWorkspace(
        client,
        { ...principal, role: membership.role, name: membership.name, verifiedAt },
        namespace,
      );
    },
  };
}

export function connect(url: string, key: string): Access {
  const client = createBackend(url, key);
  const auth: AuthRepository = new SupabaseAuthRepository(client, () => tokenStorage.getItem(sessionKey(url)));
  const memberships = new SupabaseMembershipRepository(client);
  const namespace = () => digestStringAsync(CryptoDigestAlgorithm.SHA256, url);
  const lastKey = async () => 'last-workspace-' + (await namespace());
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
      return success(
        createLogin({
          client,
          auth,
          namespace,
          lastKey,
          userId: identity.value.userId,
          memberships: available.value,
          verifiedAt: Date.now(),
        }),
      );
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
          createLogin({
            client,
            auth,
            namespace,
            lastKey,
            userId: saved.userId,
            memberships: [{ tenantId: saved.tenantId, name: saved.name, role: saved.role }],
            verifiedAt: saved.verifiedAt,
            savedClaims: {
              tenantId: saved.tenantId,
              roles: saved.roles ?? [saved.role],
              permissions: saved.permissions ?? [],
            },
          }),
        );
      } catch {
        reportError('workspace', 'resume-failed');
        return failure('unavailable');
      }
    },
  };
}
