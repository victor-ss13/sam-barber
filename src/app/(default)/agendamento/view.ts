// What the page of the link shows, in words. The page and the answer of the cancellation use the
// same function, so the screen changes without another visit to the server.
import { locales, rootLocale } from "@/i18n/locales";
import { cancelWindow, type PublicAppointment } from "@/server/booking/appointment";
import { weekdayOf } from "@/server/booking/calendar";
import { formatShortPrice } from "@/server/catalog/money";

const { booking, appointment: text } = locales[rootLocale].dict;
const longDate = (date: string) => booking.longDate(weekdayOf(date), date);

export type AppointmentView = {
  notice: string | null; // who canceled, when it was not the customer. Never the reason (R18)
  facts: { label: string; value: string }[];
  status: PublicAppointment["status"];
  statusLabel: string;
  below:
    | { kind: "cancel"; deadline: string; question: string }
    | { kind: "too_late"; text: string } // R21
    | { kind: "book_again" }
    | null; // completed or no-show
};

// "Você pode cancelar até...", also for the confirmation of the booking. null: too late, or
// nothing to cancel
export function cancelDeadlineText(item: PublicAppointment, now: Date) {
  const window = cancelWindow(item, now);
  if (!window?.open) return null;
  const { date, time } = window.until;
  return text.cancelUntil(time, date === item.date ? null : longDate(date));
}

function below(item: PublicAppointment, now: Date): AppointmentView["below"] {
  const deadline = cancelDeadlineText(item, now);
  if (deadline) {
    const day = longDate(item.date);
    const question = text.question(item.serviceName, item.barberName, day, item.time);
    return { kind: "cancel", deadline, question };
  }
  const window = cancelWindow(item, now);
  if (window) {
    const { date, time } = window.until;
    return {
      kind: "too_late",
      text: text.cancelEnded(time, date === window.today ? null : longDate(date)),
    };
  }
  const canceled = item.status === "canceled_by_customer" || item.status === "canceled_by_shop";
  return canceled ? { kind: "book_again" } : null;
}

export function appointmentView(item: PublicAppointment, now: Date): AppointmentView {
  return {
    notice: item.status === "canceled_by_shop" ? text.canceledByShop : null,
    facts: [
      { label: text.service, value: item.serviceName },
      { label: text.barber, value: item.barberName },
      { label: text.date, value: longDate(item.date) },
      { label: text.time, value: item.time },
      { label: text.price, value: formatShortPrice(item.priceCents) },
    ],
    status: item.status,
    statusLabel: text.statuses[item.status],
    below: below(item, now),
  };
}
