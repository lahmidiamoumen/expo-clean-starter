import type { LocalDatabase } from '../shared/data/database/types';
import type { Principal } from '../shared/domain/Principal';
import type { WorkspaceFeature } from '../presentation/workspace';
import type { AccessStateReporter } from '../shared/domain/AccessState';
import type { AppVersionGate } from '../shared/domain/AppVersionGate';
export type FeatureRuntime = WorkspaceFeature;
export interface FeatureContext {
  readonly database: LocalDatabase;
  readonly principal: Principal;
  readonly accessState: AccessStateReporter;
  readonly appVersionGate: AppVersionGate;
  readonly verifiedAt: number;
  readonly requestSync?: () => void;
}
export interface FeatureFactory {
  readonly id: string;
  readonly title: string;
  readonly schema: Record<string, unknown>;
  open(context: FeatureContext): FeatureRuntime;
}
