// One JSON line per event. Never pass passwords, cookies, codes, e-mails, phones or names.

type LogLevel = "debug" | "info" | "warn" | "error";

type LogEntry = {
  requestId?: string;
  route?: string;
  result: string;
  errorName?: string;
  errorCode?: string;
  durationMs?: number;
};

export function log(level: LogLevel, { requestId, route, result, ...rest }: LogEntry) {
  console.log(
    JSON.stringify({
      time: new Date().toISOString(),
      level,
      requestId: requestId ?? null,
      route: route ?? null,
      result,
      ...rest,
    }),
  );
}

// The message of a database error carries the query parameters: keep only name and code
export function describeError(error: unknown): Pick<LogEntry, "errorName" | "errorCode"> {
  if (!(error instanceof Error)) return { errorName: typeof error };
  const { code } = (error.cause ?? error) as { code?: unknown };
  return { errorName: error.name, errorCode: typeof code === "string" ? code : undefined };
}
