"use server";

// Public POST endpoints. Who is asking comes from the cookie, never from the arguments, and the id
// is checked against the phone of the access by src/server/customer/appointments.ts
import { refresh } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { accessEnded, forgetAccessToken, readAccessToken } from "@/app/_auth/customer-access";
import { locales, rootLocale } from "@/i18n/locales";
import { endAccess } from "@/server/customer/access";
import { cancelWithAccess } from "@/server/customer/appointments";
import { getDb } from "@/server/db/client";
import type { CancelAnswer } from "../agendamento/actions";
import { appointmentView } from "../agendamento/view";

const text = locales[rootLocale].dict.appointment;

export async function cancelMineAction(id: string): Promise<CancelAnswer> {
  const now = new Date(); // R69
  const result = await cancelWithAccess(getDb(), await readAccessToken(), id, now);
  if (result.status === "no_access") accessEnded();
  if (result.status === "not_found") return { status: "not_found" };
  refresh(); // the list kept for the "back" button still has it as scheduled

  // Not when the shop canceled: it was not this request, nor the customer
  const byCustomer = result.appointment.status === "canceled_by_customer";
  return {
    status: "answered",
    view: appointmentView(result.appointment, now),
    ...(byCustomer ? { message: text.canceled } : {}),
  };
}

export async function signOutCustomerAction(): Promise<void> {
  await endAccess(getDb(), await readAccessToken());
  await forgetAccessToken();
  redirect("/entrar", RedirectType.replace);
}
