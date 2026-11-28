import type { Access } from '../presentation/workspace';
import { backend } from './backend';
import { preview } from './preview';
import { connect } from './connect';
import { failure } from '../shared/domain/Result';

const config = backend(
  typeof process.env.EXPO_PUBLIC_BACKEND === 'string' ? process.env.EXPO_PUBLIC_BACKEND : undefined,
  __DEV__,
  typeof process.env.EXPO_PUBLIC_SUPABASE_URL === 'string' ? process.env.EXPO_PUBLIC_SUPABASE_URL : undefined,
  typeof process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY === 'string'
    ? process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    : undefined,
);
function createAccess(): Access {
  if (config.mode === 'preview') return preview();
  if (config.mode === 'supabase') return connect(config.url, config.key);
  return {
    mode: 'configuration-error',
    requiresDeviceUnlock: false,
    unlock: () => Promise.resolve(false),
    start: () => () => {},
    resume: () => Promise.resolve(failure('unavailable')),
    testStorage: () => Promise.reject(new Error('Configuration required.')),
    open: () => Promise.resolve(failure('unavailable')),
  };
}
export const access = createAccess();
