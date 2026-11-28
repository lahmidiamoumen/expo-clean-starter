import type { Result } from '../../../shared/domain/Result';
import type { Membership } from '../domain/Membership';
export interface MembershipRepository {
  list(): Promise<Result<readonly Membership[], 'session-expired' | 'unavailable'>>;
}
