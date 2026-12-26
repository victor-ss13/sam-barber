// The gate of the pages of the account. Without an account there is nothing to show here: with the
// access of a phone only, the list of the phone
import { redirect, RedirectType } from "next/navigation";
import { findAccess } from "@/server/customer/access";
import { findProfile } from "@/server/customer/account";
import { getDb } from "@/server/db/client";
import { accessEnded, readAccessToken } from "./customer-access";

export async function requireAccount() {
  const token = await readAccessToken(); // before the database: see entrar/page.tsx
  const now = new Date();
  const profile = await findProfile(getDb(), token, now);
  if (profile) return profile;
  if (await findAccess(getDb(), token, now)) redirect("/meus-horarios", RedirectType.replace);
  accessEnded();
}
