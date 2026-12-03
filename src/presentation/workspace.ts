import type { ComponentType } from 'react';
import type { Identity } from '../modules/auth';
import type { Membership } from '../modules/tenancy';
import type { Result } from '../shared/domain/Result';
import type { AccessStateReader } from '../shared/domain/AccessState';
import type { Principal } from '../shared/domain/Principal';
import type { AppVersionGate, AppVersionState } from '../shared/domain/AppVersionGate';
export interface FeatureViewProps {
  leave: () => void;
  switchWorkspace: () => void;
  openEvidenceDetail?: (evidenceId: string) => void;
}
export interface WorkspaceFeature {
  readonly id: string;
  readonly title: string;
  readonly View: ComponentType<FeatureViewProps>;
  readonly EvidenceView?: ComponentType<{ evidenceId: string; back: () => void }>;
  synchronize(): Promise<'idle' | 'pending' | 'reauth_required' | 'access_revoked' | 'revoked'>;
  close(): Promise<void> | void;
}
export interface Workspace {
  features: readonly WorkspaceFeature[];
  principal: Principal;
  accessState: AccessStateReader;
  appVersionGate: AppVersionGate;
  synchronize(): Promise<void>;
  unresolvedWork(): { readonly pending: number; readonly quarantined: number };
  diagnostics(): WorkspaceDiagnostics;
  close(): Promise<void>;
}
export interface WorkspaceDiagnostics {
  readonly appVersion: string;
  readonly schemaVersion: string;
  readonly appCompatibility: AppVersionState;
  readonly pendingOutbox: number;
  readonly quarantinedOutbox: number;
  readonly remoteKeyStreams: number;
  readonly sync: readonly { readonly featureId: string; readonly status: string }[];
  readonly lastErrorCode: string | null;
}
export interface Login {
  identity: Identity;
  memberships: readonly Membership[];
  select(membership: Membership): Promise<Result<Workspace, 'storage-unavailable'>>;
  activate?(workspace: Workspace): Promise<Result<void, 'storage-unavailable'>>;
  invalidate?(): void;
  close(): Promise<void>;
}
export interface Access {
  mode: 'preview' | 'supabase' | 'configuration-error';
  readonly requiresDeviceUnlock: boolean;
  unlock(): Promise<boolean>;
  start(): () => void;
  open(
    email: string,
    password: string,
  ): Promise<Result<Login, 'invalid-credentials' | 'session-expired' | 'unavailable'>>;
  resume(): Promise<Result<Login, 'unavailable'>>;
  testStorage(): Promise<string>;
}
