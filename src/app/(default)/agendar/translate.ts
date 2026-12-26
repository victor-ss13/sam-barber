// Between the form of the booking and src/server/booking/, for the two actions that receive it: the
// one of the customer and the one of the staff. Nothing is decided here.
import { locales, rootLocale } from "@/i18n/locales";
import { formatShortPrice } from "@/server/catalog/money";
import type { PublicAppointment } from "@/server/booking/appointment";
import { weekdayOf } from "@/server/booking/calendar";
import type { Reservation, ReservationRefusal } from "@/server/booking/reserve";
import { cancelDeadlineText } from "../agendamento/view";
import type { BookingRefusal, CustomerField } from "./form-state";

const text = locales[rootLocale].dict.booking;

export function readBooking(formData: FormData) {
  const read = (key: string) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : "";
  };
  // An empty text would become 0, which is a valid price
  const readNumber = (key: string) => (read(key) ? Number(read(key)) : NaN);
  return {
    code: read("codigo"),
    serviceId: read("servico"),
    barberId: read("barbeiro"),
    date: read("dia"),
    time: read("hora"),
    customer: {
      firstName: read("firstName"),
      lastName: read("lastName"),
      phone: read("phone"),
      email: read("email"),
    },
    seen: {
      priceCents: readNumber("preco"),
      durationMinutes: readNumber("duracao"),
      shortNotice: read("aviso") === "1",
    },
  } satisfies Reservation & { code: string };
}

// The customer and the staff read different words about the same refusal
type Words = {
  lost: { service: string; barber: string; time: string; timeTaken: string };
  serviceChanged: (price: string, duration: string) => string;
  shortNoticeNow: string;
};

export function refusalAnswer(result: ReservationRefusal, words: Words): BookingRefusal {
  switch (result.status) {
    case "invalid": {
      const { errors } = result;
      const found: Partial<Record<CustomerField, string>> = {};
      if (errors.firstName) found.firstName = text.fieldErrors.firstName[errors.firstName];
      if (errors.lastName) found.lastName = text.fieldErrors.lastName[errors.lastName];
      if (errors.phone) found.phone = text.fieldErrors.phone[errors.phone];
      if (errors.email) found.email = text.fieldErrors.email[errors.email];
      return { status: "invalid", errors: found };
    }
    case "service_unavailable":
      return { status: "choose_again", step: 1, message: words.lost.service };
    case "barber_unavailable":
      return { status: "choose_again", step: 2, message: words.lost.barber };
    case "time_unavailable":
      return { status: "choose_again", step: 3, message: words.lost.time };
    case "time_taken":
      return { status: "choose_again", step: 3, message: words.lost.timeTaken };
    case "visitor_limit": // R108: the form stays, with what was typed
      return { status: "confirm_again", message: text.visitorLimit };
    case "service_changed": {
      const { priceCents, durationMinutes } = result.service;
      const price = formatShortPrice(priceCents);
      return {
        status: "confirm_again",
        message: words.serviceChanged(price, text.minutes(durationMinutes)),
        seen: { priceCents, durationMinutes, price },
      };
    }
    case "short_notice":
      return { status: "confirm_again", message: words.shortNoticeNow, shortNotice: true };
  }
}

// The summary and the messages that the customer would get (R32), without the link
export function bookedWords(item: PublicAppointment, firstName: string, now: Date) {
  const { serviceName, barberName, date, time } = item;
  const day = text.longDate(weekdayOf(date), date);
  const cancelable = cancelDeadlineText(item, now) !== null;
  const price = formatShortPrice(item.priceCents);
  return {
    summary: `${text.fullSummary(serviceName, barberName, day, time)} ${price}`,
    messages: item.channels.map((channel) => ({
      title: text.simulated[channel],
      text: text.bookedMessage(firstName.trim(), serviceName, barberName, day, time, cancelable),
    })),
  };
}
