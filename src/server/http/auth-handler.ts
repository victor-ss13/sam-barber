import type { Auth } from "../auth/create-auth";
import { codeForStatus, errorResponse } from "./errors";
import { handleRoute } from "./route";

// Takes a function so that a configuration failure is also answered in the standard shape
export function handleAuthRequest(getAuth: () => Auth, request: Request) {
  return handleRoute(request, async (requestId) => {
    const response = await getAuth().handler(request);
    if (response.status >= 400) {
      return errorResponse(codeForStatus(response.status), requestId, {
        status: response.status,
        headers: response.headers,
      });
    }
    const headers = new Headers(response.headers);
    headers.set("x-request-id", requestId);
    return new Response(response.body, { status: response.status, headers });
  });
}
