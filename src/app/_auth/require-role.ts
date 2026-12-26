import { headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { getAuth } from "@/server/auth";
import { checkAccess, type Access } from "@/server/auth/access";
import { getDb } from "@/server/db/client";
import type { Role } from "@/server/auth/roles";
import { wasDemoVisit } from "@/server/demo/visit-marker";
import { isDemoMode } from "@/server/env";
import { describeError, log } from "@/server/log";

// The only door to the internal area: every internal page and action calls it
export async function requireRole(
  allowed: readonly Role[],
  route: string,
  // duringPasswordChange: only the change of one's own password lets a provisional password in
  // (R54). visitor: whether the visitor of the demo uses this page or action (R107). Forgetting
  // it refuses the visitor
  { duringPasswordChange = false, visitor = false } = {},
) {
  // Outside the try: Next uses an exception here to mark the page as dynamic
  const requestHeaders = await headers();

  let access: Access;
  try {
    access = await checkAccess(getAuth(), getDb(), requestHeaders, allowed);
  } catch (error) {
    // Denies, and does not let a database message (with the session token) reach the console
    const { errorName, errorCode } = describeError(error);
    throw new Error(`Access check failed: ${errorName} ${errorCode ?? ""}`);
  }

  if (access.status === "granted") {
    if (!access.demo || visitor) return access;
    log("warn", { route, result: "demo_refused" });
    forbidden();
  }
  if (access.status === "password_change_required") {
    // The page of the change still respects its own list of roles
    if (duringPasswordChange && allowed.includes(access.role)) return access;
    if (!duringPasswordChange) redirect("/equipe/senha");
  }

  log("warn", { route, result: `access_${access.status}` });
  if (access.status === "anonymous") {
    // A visitor of the demo whose access ended goes to the home page, where one enters again
    if (isDemoMode() && (access.demoEnded || wasDemoVisit(requestHeaders))) {
      redirect("/?visita=encerrada");
    }
    redirect("/equipe/entrar");
  }
  forbidden();
}
