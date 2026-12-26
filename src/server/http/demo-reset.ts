// The daily cleaning as the schedule of Vercel calls it (vercel.json): GET with the secret
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import type { ResetResult } from "../demo/reset";
import { cronSecret, isDemoMode } from "../env";
import { describeError, log } from "../log";
import { errorResponse } from "./errors";

const route = "/api/demo/reset";

// Over digests of the same size: neither the content nor the length of the secret shows in the time
const digest = (value: string) => createHash("sha256").update(value).digest();

export async function handleDemoReset(request: Request, run: () => Promise<ResetResult>) {
  const requestId = randomUUID();
  const headers = new Headers({ "cache-control": "no-store" });
  const refuse = (code: "not_found" | "unauthorized" | "unexpected") =>
    errorResponse(code, requestId, { headers });

  if (!isDemoMode()) return refuse("not_found"); // R105
  const secret = cronSecret();
  const given = request.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) {
    log("warn", { requestId, route, result: "reset_unauthorized" });
    return refuse("unauthorized");
  }

  const start = Date.now();
  try {
    const result = await run();
    log("info", { requestId, route, result, durationMs: Date.now() - start });
    headers.set("x-request-id", requestId);
    return Response.json({ result }, { headers });
  } catch (error) {
    const durationMs = Date.now() - start;
    log("error", { requestId, route, result: "reset_failed", durationMs, ...describeError(error) });
    return refuse("unexpected");
  }
}
