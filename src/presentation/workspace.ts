import type { ComponentType } from 'react';
import type { Identity } from '../modules/auth';
import type { Membership, Principal } from '../modules/tenancy';
import type { Result } from '../shared/domain/Result';
export interface FeatureViewProps {
  leave: () => void;
  switchWorkspace: () => void;
}
export interface WorkspaceFeature {
  readonly id: string;
  readonly title: string;
  readonly View: ComponentType<FeatureViewProps>;
  synchronize(): Promise<'idle' | 'pending' | 'revoked'>;
  close(): Promise<void> | void;
}
export interface Workspace {
  features: readonly WorkspaceFeature[];
  principal: Principal;
  synchronize(): Promise<void>;
  close(): Promise<void>;
}
export interface Login {
  identity: Identity;
  memberships: readonly Membership[];
  select(membership: Membership): Promise<Result<Workspace, 'storage-unavailable'>>;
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
