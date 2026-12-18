import { headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { getAuth } from "@/server/auth";
import { checkAccess, type Access } from "@/server/auth/access";
import type { Role } from "@/server/auth/roles";
import { describeError, log } from "@/server/log";

// The only door to the internal area: every internal page and action calls it
export async function requireRole(allowed: readonly Role[], route: string) {
  // Outside the try: Next uses an exception here to mark the page as dynamic
  const requestHeaders = await headers();

  let access: Access;
  try {
    access = await checkAccess(getAuth(), requestHeaders, allowed);
  } catch (error) {
    // Denies, and does not let a database message (with the session token) reach the console
    const { errorName, errorCode } = describeError(error);
    throw new Error(`Access check failed: ${errorName} ${errorCode ?? ""}`);
  }

  if (access.status === "granted") return access;

  log("warn", { route, result: `access_${access.status}` });
  if (access.status === "anonymous") redirect("/equipe/entrar");
  forbidden();
}
