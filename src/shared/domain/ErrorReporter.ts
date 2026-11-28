/** Only allowlisted codes cross this boundary. Never send exception text or payloads. */
export type ErrorReporter = (module: string, code: string) => void;
