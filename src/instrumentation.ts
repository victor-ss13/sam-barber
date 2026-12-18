import type { Instrumentation } from "next";
import { describeError, log } from "@/server/log";

// Runs once when the server starts, not during the build
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getEnv } = await import("@/server/env");
    try {
      getEnv();
    } catch (error) {
      // The message of this error only has variable names
      log("error", { result: (error as Error).message });
      process.exit(1);
    }
  }
}

// Errors of pages: the digest is the code that the error page shows to the user
export const onRequestError: Instrumentation.onRequestError = (error, _request, context) => {
  const { digest } = error as { digest?: string };
  log("error", {
    requestId: digest,
    route: context.routePath,
    result: "unexpected_error",
    ...describeError(error),
  });
};
