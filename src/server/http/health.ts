import type { Pool } from "pg";
import { describeError, log } from "../log";
import { errorResponse } from "./errors";
import { handleRoute } from "./route";

export function handleHealth(getPool: () => Pool, request: Request) {
  return handleRoute(request, async (requestId) => {
    try {
      await getPool().query("select 1");
    } catch (error) {
      log("error", { requestId, result: "database_unavailable", ...describeError(error) });
      return errorResponse("unexpected", requestId, { status: 503 });
    }
    return Response.json({ status: "ok" }, { headers: { "cache-control": "no-store" } });
  });
}
