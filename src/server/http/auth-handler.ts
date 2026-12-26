import type { Auth } from "../auth/create-auth";
import { codeForStatus, errorResponse, type ErrorCode } from "./errors";
import { handleRoute } from "./route";

// The only routes of Better Auth open to the outside. All the others are closed, including
// the ones that a new version of the library may add.
const publicPaths = new Set([
  "/api/auth/sign-in/email",
  "/api/auth/sign-out",
  "/api/auth/change-password",
  "/api/auth/sign-in/demo", // R31: answers 404 while the demo is off
]);

// Reasons that the password screen needs to tell apart. Nothing else of the body goes out
const reasons: Record<string, ErrorCode> = {
  INVALID_PASSWORD: "wrong_password",
  PASSWORD_TOO_SHORT: "password_too_short",
  PASSWORD_UNCHANGED: "password_unchanged",
};

async function reasonOf(request: Request, response: Response) {
  if (!new URL(request.url).pathname.endsWith("/change-password")) return undefined;
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { code?: string } | null;
  return reasons[body?.code ?? ""];
}

// Takes a function so that a configuration failure is also answered in the standard shape
export function handleAuthRequest(getAuth: () => Auth, request: Request) {
  return handleRoute(request, async (requestId) => {
    if (!publicPaths.has(new URL(request.url).pathname)) {
      return errorResponse("not_found", requestId);
    }
    const response = await getAuth().handler(request);
    if (response.status >= 400) {
      const code = (await reasonOf(request, response)) ?? codeForStatus(response.status);
      return errorResponse(code, requestId, {
        status: response.status,
        headers: response.headers,
      });
    }
    const headers = new Headers(response.headers);
    headers.set("x-request-id", requestId);
    return new Response(response.body, { status: response.status, headers });
  });
}
