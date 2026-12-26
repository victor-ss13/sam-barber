import { forbidden } from "next/navigation";
import { cache } from "react";
import { staffRoles, type Role } from "@/server/auth/roles";
import { findViewer } from "@/server/auth/viewer";
import { getDb } from "@/server/db/client";
import { withoutDetails } from "@/server/db/errors";
import { log } from "@/server/log";
import { requireRole } from "./require-role";

// requireRole for the pages and actions of appointments: it also says whose agenda it is.
// One check per request, shared by the title, the page and its not-found.tsx: they pass the same
// arguments. "visitor" lets the visitor of the demo in (R107)
export const requireViewer = cache(
  async (route: string, allowed: readonly Role[] = staffRoles, visitor?: "visitor") => {
    const { userId, demo } = await requireRole(allowed, route, { visitor: visitor === "visitor" });
    const viewer = await findViewer(getDb(), userId).catch((error) => {
      throw withoutDetails(error);
    });
    // "demo" only for what the page shows, never for what it may do
    if (viewer) return demo ? { ...viewer, demo } : viewer;
    // Only if the access was taken away between the two checks
    log("warn", { route, result: "access_forbidden" });
    forbidden();
  },
);
