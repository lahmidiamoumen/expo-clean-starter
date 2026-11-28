import type { ErrorReporter } from '../domain/ErrorReporter';
let binding: ErrorReporter = (module, code) => {
  if (typeof __DEV__ !== 'undefined' && __DEV__ && process.env.NODE_ENV !== 'test') console.error({ module, code });
};
/** Configure once in the composition root. Reporters receive allowlisted identifiers only. */
export function configureErrorReporter(reporter: ErrorReporter) {
  binding = reporter;
}
export const reportError: ErrorReporter = (module, code) => {
  binding(module, code);
};
