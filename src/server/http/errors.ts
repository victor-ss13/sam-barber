import { locales, rootLocale } from "@/i18n/locales";

const statuses = {
  invalid_input: 400,
  wrong_password: 400,
  password_too_short: 400,
  password_unchanged: 400,
  unauthorized: 401,
  not_found: 404,
  too_many_requests: 429,
  unexpected: 500,
} as const;

export type ErrorCode = keyof typeof statuses;

// The only shape of an API error: a message for the user and the request id, nothing internal
export function errorResponse(
  code: ErrorCode,
  requestId: string,
  { status = statuses[code] as number, headers }: { status?: number; headers?: Headers } = {},
) {
  const result = new Headers(headers);
  result.set("x-request-id", requestId);
  result.delete("content-length");
  result.set("content-type", "application/json");
  const message = locales[rootLocale].dict.errors[code];
  return new Response(JSON.stringify({ error: { code, message, requestId } }), {
    status,
    headers: result,
  });
}

export function codeForStatus(status: number): ErrorCode {
  if (status === 401 || status === 403) return "unauthorized";
  if (status === 404) return "not_found";
  if (status === 429) return "too_many_requests";
  return status < 500 ? "invalid_input" : "unexpected";
}
