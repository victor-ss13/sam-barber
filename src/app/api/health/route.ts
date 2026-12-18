import { getPool } from "@/server/db/client";
import { handleHealth } from "@/server/http/health";

export const dynamic = "force-dynamic";

export const GET = (request: Request) => handleHealth(getPool, request);
