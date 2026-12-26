"use server";

// A public POST endpoint. Who books comes from the session. The barber sent by the browser only
// counts for the admin, and src/server/booking/staff-booking.ts is what decides that.
import { requireViewer } from "@/app/_auth/require-viewer";
import { readVisit } from "@/app/_auth/visit";
import { staffRoles } from "@/server/auth/roles";
import { locales, rootLocale } from "@/i18n/locales";
import { bookByStaff } from "@/server/booking/staff-booking";
import { getDb } from "@/server/db/client";
import type { StaffBookingAnswer } from "../../../agendar/form-state";
import { bookedWords, readBooking, refusalAnswer } from "../../../agendar/translate";
import { agendaHref } from "../../agenda-view";

const text = locales[rootLocale].dict.agenda.booking;

export async function staffBookAction(formData: FormData): Promise<StaffBookingAnswer> {
  const now = new Date(); // before the checks, which also take time
  const viewer = await requireViewer("/equipe/agenda/novo", staffRoles, "visitor");
  const input = readBooking(formData);
  const result = await bookByStaff(getDb(), viewer, input, now, await readVisit());

  if (result.status === "booked") {
    const { appointment } = result;
    return {
      status: "booked",
      ...bookedWords(appointment, input.customer.firstName, now),
      // Booked, so the barber chosen by the admin is a real one
      agendaHref: agendaHref(
        appointment.date,
        viewer.role === "admin" ? input.barberId : undefined,
      ),
    };
  }
  // A barber did not choose the barber, so there is no such step to go back to
  if (result.status === "barber_unavailable" && viewer.role === "barber") {
    return { status: "choose_again", step: 3, message: text.noHours };
  }
  return refusalAnswer(result, text);
}
