"use server";

// A public POST endpoint. The phone is the one of the access, not one the browser sends
import { redirect, RedirectType } from "next/navigation";
import { accessEnded, readAccessToken, saveAccessToken } from "@/app/_auth/customer-access";
import { createAccount } from "@/server/customer/account";
import { getDb } from "@/server/db/client";
import { fieldErrors, type FieldErrors } from "../field-errors";

export async function createAccountAction(input: {
  firstName: string;
  lastName: string;
  email: string;
}): Promise<{ errors: FieldErrors }> {
  const { firstName, lastName, email } = input ?? {};
  const fields = { firstName, lastName, email };
  const result = await createAccount(getDb(), await readAccessToken(), fields, new Date());
  if (result.status === "no_access") accessEnded();
  if (result.status === "invalid") return { errors: fieldErrors(result.errors) };
  if (result.status === "connected") redirect("/meus-horarios", RedirectType.replace);
  await saveAccessToken(result.token, result.maxAgeSeconds);
  redirect("/meus-horarios?criada=1", RedirectType.replace);
}
