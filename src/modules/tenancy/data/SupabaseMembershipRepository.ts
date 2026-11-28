import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../../shared/data/supabase/database';
import { failure, success } from '../../../shared/domain/Result';
import type { MembershipRepository } from '..';
import { readFailure } from '../../../shared/data/supabase/readFailure';
import { reportError } from '../../../shared/data/reportError';

export class SupabaseMembershipRepository implements MembershipRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}
  async list() {
    try {
      const { data, error, status } = await this.client.from('memberships').select('tenant_id,role,tenants(name)');
      if (error) {
        const reason = readFailure(error.code, status);
        return failure(reason === 'session-expired' ? reason : 'unavailable');
      }
      return success(data.map((row) => ({ tenantId: row.tenant_id, role: row.role, name: row.tenants.name })));
    } catch {
      reportError('tenancy', 'membership-read-failed');
      return failure('unavailable');
    }
  }
}
