import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../shared/data/supabase/database';
import type { Principal } from '../shared/domain/Principal';
import type { FeatureFactory } from './features';
export interface FeatureRegistration {
  readonly id: string;
  preview(principal: Principal): FeatureFactory;
  supabase(client: SupabaseClient<Database>, principal: Principal): FeatureFactory | null;
}
