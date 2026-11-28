import type { Result } from '../../../shared/domain/Result';
export interface Identity {
  readonly userId: string;
}
export type AuthError = 'invalid-credentials' | 'unavailable';
export interface AuthRepository {
  signIn(email: string, password: string): Promise<Result<Identity, AuthError>>;
  session(): Promise<Result<Identity | null, 'unavailable'>>;
  signOut(): Promise<void>;
}
