export class DatabaseIntegrityError extends Error {}

/** Capacity, busy and ordinary I/O failures remain retryable; corruption does not. */
export function isIntegrityFailure(error: unknown, depth = 0): boolean {
  if (error instanceof DatabaseIntegrityError) return true;
  if (!(error instanceof Error) || depth > 8) return false;
  if (/SQLITE_(CORRUPT|NOTADB)|database disk image is malformed|file is not a database/i.test(error.message))
    return true;
  return isIntegrityFailure(error.cause, depth + 1);
}
