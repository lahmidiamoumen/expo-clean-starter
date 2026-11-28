import type { LocalDatabase } from '../shared/data/database/types';
import type { Principal } from '../modules/tenancy';
import type { WorkspaceFeature } from '../presentation/workspace';
export type FeatureRuntime = WorkspaceFeature;
export interface FeatureContext {
  readonly database: LocalDatabase;
  readonly principal: Principal;
  readonly verifiedAt: number;
  readonly requestSync?: () => void;
}
export interface FeatureFactory {
  readonly id: string;
  readonly title: string;
  readonly schema: Record<string, unknown>;
  open(context: FeatureContext): FeatureRuntime;
}
