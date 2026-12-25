import { describeError } from "../log";

// Drizzle wraps the error of pg: the code and the constraint are in .cause
export function databaseRefusal(error: unknown): { code?: string; constraint?: string } {
  const cause = (error instanceof Error ? (error.cause ?? error) : null) as {
    code?: string;
    constraint?: string;
  } | null;
  return cause ?? {};
}

// The message of a Drizzle error carries the query parameters (names, e-mails, hashes), and
// Next prints uncaught errors. Operations on personal data rethrow this instead.
export function withoutDetails(error: unknown): Error {
  const { errorName, errorCode } = describeError(error);
  // The code (23514, 40P01) has no personal data, and the log needs it
  return Object.assign(new Error(`Database failure: ${errorName} ${errorCode ?? ""}`.trim()), {
    code: errorCode,
  });
}
