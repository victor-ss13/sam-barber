// The one place that reads where a request came from, for the limit of the demo (R108)
import { headers } from "next/headers";
import type { Visit } from "@/server/demo/limit";

export async function readVisit(): Promise<Visit> {
  return { forwardedFor: (await headers()).get("x-forwarded-for") };
}
