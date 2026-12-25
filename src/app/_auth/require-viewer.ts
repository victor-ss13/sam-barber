import { forbidden } from "next/navigation";
import { cache } from "react";
import { staffRoles } from "@/server/auth/roles";
import { findViewer } from "@/server/auth/viewer";
import { getDb } from "@/server/db/client";
import { withoutDetails } from "@/server/db/errors";
import { log } from "@/server/log";
import { requireRole } from "./require-role";

// requireRole for the pages that show appointments: it also says whose agenda the person sees.
// One check per request, shared by the title, the page and its not-found.tsx
export const requireViewer = cache(async (route: string) => {
  const { userId } = await requireRole(staffRoles, route);
  const viewer = await findViewer(getDb(), userId).catch((error) => {
    throw withoutDetails(error);
  });
  if (viewer) return viewer;
  // Only if the access was taken away between the two checks
  log("warn", { route, result: "access_forbidden" });
  forbidden();
});
