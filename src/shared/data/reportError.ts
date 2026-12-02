import type { ErrorReporter } from '../domain/ErrorReporter';
const allowedCodes: Readonly<Record<string, readonly string[]>> = {
  auth: ['sign-in-failed', 'session-restore-failed'],
  'device-lock': ['unlock-failed'],
  'stock.local': ['observer-failed'],
  'stock.remote': ['request-failed'],
  'stock.repository': ['local-write-failed', 'quarantine-dismiss-failed', 'sync-request-failed'],
  'sync.scheduler': ['run-failed'],
  tenancy: ['membership-read-failed'],
  workspace: ['open-failed', 'resume-failed'],
};

let binding: ErrorReporter = (module, code) => {
  if (typeof __DEV__ !== 'undefined' && __DEV__ && process.env.NODE_ENV !== 'test') console.error({ module, code });
};
/** Configure once in the composition root. Reporters receive allowlisted identifiers only. */
export function configureErrorReporter(reporter: ErrorReporter) {
  binding = reporter;
}
export const reportError: ErrorReporter = (module, code) => {
  const moduleCodes = Object.hasOwn(allowedCodes, module) ? allowedCodes[module] : undefined;
  const allowedModule = moduleCodes ? module : 'unknown';
  const allowedCode = moduleCodes?.includes(code) ? code : 'unknown';
  binding(allowedModule, allowedCode);
};
