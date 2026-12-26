import { getDb } from "@/server/db/client";
import { resetDemo } from "@/server/demo/reset";
import { handleDemoReset } from "@/server/http/demo-reset";

export const dynamic = "force-dynamic";

export const GET = (request: Request) =>
  handleDemoReset(request, () => resetDemo(getDb(), new Date()));

// Without this, Next would answer HEAD by running GET
export const HEAD = () => new Response(null, { status: 405, headers: { allow: "GET" } });
