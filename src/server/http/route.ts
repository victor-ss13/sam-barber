import { describeError, log } from "../log";
import { errorResponse } from "./errors";

// Wraps a route handler: request id, one log line and no internal detail on failure
export async function handleRoute(
  request: Request,
  handler: (requestId: string) => Promise<Response>,
) {
  const requestId = crypto.randomUUID();
  // Path only: a query string may carry a secret
  const route = new URL(request.url).pathname;

  try {
    const response = await handler(requestId);
    const level = response.status >= 500 ? "error" : response.status >= 400 ? "warn" : "info";
    log(level, { requestId, route, result: String(response.status) });
    return response;
  } catch (error) {
    log("error", { requestId, route, result: "unexpected_error", ...describeError(error) });
    return errorResponse("unexpected", requestId);
  }
}
