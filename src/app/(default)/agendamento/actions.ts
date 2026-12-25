"use server";

// A public POST endpoint. The code is the only proof, and src/server/booking/cancel.ts checks it.
import { locales, rootLocale } from "@/i18n/locales";
import { cancelByCustomer } from "@/server/booking/cancel";
import { getDb } from "@/server/db/client";
import { appointmentView, type AppointmentView } from "./view";

const text = locales[rootLocale].dict.appointment;

export type CancelAnswer =
  { status: "not_found" } | { status: "answered"; view: AppointmentView; message?: string };

export async function cancelAction(code: string): Promise<CancelAnswer> {
  const now = new Date(); // R69
  const result = await cancelByCustomer(getDb(), code, now);
  if (result.status === "not_found") return { status: "not_found" };

  // Not when the shop canceled: it was not this request, nor the customer
  const byCustomer = result.appointment.status === "canceled_by_customer";
  return {
    status: "answered",
    view: appointmentView(result.appointment, now),
    ...(byCustomer ? { message: text.canceled } : {}),
  };
}
