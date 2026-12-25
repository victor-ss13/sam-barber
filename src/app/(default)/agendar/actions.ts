"use server";

// A public POST endpoint. It only translates between the screen and src/server/booking/, where
// everything is checked again (R62).
import { locales, rootLocale } from "@/i18n/locales";
import { book } from "@/server/booking/book";
import { weekdayOf } from "@/server/booking/calendar";
import { formatPhone, randomExamplePhone } from "@/server/booking/customer";
import { newLinkCode } from "@/server/booking/link-code";
import { formatShortPrice } from "@/server/catalog/money";
import { getDb } from "@/server/db/client";
import { cancelDeadlineText } from "../agendamento/view";
import type { BookingAnswer, CustomerField } from "./form-state";

const text = locales[rootLocale].dict.booking;

export async function bookAction(formData: FormData): Promise<BookingAnswer> {
  const read = (key: string) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : "";
  };
  // An empty text would become 0, which is a valid price
  const readNumber = (key: string) => (read(key) ? Number(read(key)) : NaN);

  const date = read("dia");
  const time = read("hora");
  const now = new Date();
  const result = await book(
    getDb(),
    {
      code: read("codigo"),
      serviceId: read("servico"),
      barberId: read("barbeiro"),
      date,
      time,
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
    },
    now,
  );

  switch (result.status) {
    case "booked": {
      const { serviceName, barberName, priceCents, channels, ...when } = result.appointment;
      const cancelText = cancelDeadlineText(result.appointment, now);
      const day = text.longDate(weekdayOf(when.date), when.date);
      return {
        status: "booked",
        summary: `${text.fullSummary(serviceName, barberName, day, when.time)} ${formatShortPrice(priceCents)}`,
        cancelText,
        messages: channels.map((channel) => ({
          title: text.simulated[channel],
          text: text.bookedMessage(
            read("firstName").trim(),
            serviceName,
            barberName,
            day,
            when.time,
            cancelText !== null,
          ),
        })),
        nextCode: newLinkCode(),
      };
    }
    case "invalid": {
      const { errors } = result;
      const words: Partial<Record<CustomerField, string>> = {};
      if (errors.firstName) words.firstName = text.fieldErrors.firstName[errors.firstName];
      if (errors.lastName) words.lastName = text.fieldErrors.lastName[errors.lastName];
      if (errors.phone) words.phone = text.fieldErrors.phone[errors.phone];
      if (errors.email) words.email = text.fieldErrors.email[errors.email];
      return { status: "invalid", errors: words };
    }
    case "too_many":
      // R28 must not hold the visitor of the demo: the message brings a number to use
      return {
        status: "invalid",
        errors: { phone: text.tooMany(formatPhone(randomExamplePhone())) },
      };
    case "service_unavailable":
      return { status: "choose_again", step: 1, message: text.lost.service };
    case "barber_unavailable":
      return { status: "choose_again", step: 2, message: text.lost.barber };
    case "time_unavailable":
      return { status: "choose_again", step: 3, message: text.lost.time };
    case "time_taken":
      return { status: "choose_again", step: 3, message: text.lost.timeTaken };
    case "service_changed": {
      const { priceCents, durationMinutes } = result.service;
      const price = formatShortPrice(priceCents);
      return {
        status: "confirm_again",
        message: text.serviceChanged(price, text.minutes(durationMinutes)),
        seen: { priceCents, durationMinutes, price },
      };
    }
    case "short_notice":
      return { status: "confirm_again", message: text.shortNoticeNow, shortNotice: true };
    case "new_code":
      return { status: "confirm_again", message: text.newCode, code: result.code };
  }
}
