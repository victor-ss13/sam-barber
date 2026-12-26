"use server";

// A public POST endpoint. It only translates between the screen and src/server/booking/, where
// everything is checked again (R62).
import { readAccessToken } from "@/app/_auth/customer-access";
import { readVisit } from "@/app/_auth/visit";
import { locales, rootLocale } from "@/i18n/locales";
import { book } from "@/server/booking/book";
import { formatPhone, randomExamplePhone } from "@/server/booking/customer";
import { newLinkCode } from "@/server/booking/link-code";
import { getDb } from "@/server/db/client";
import { cancelDeadlineText } from "../agendamento/view";
import type { BookingAnswer } from "./form-state";
import { bookedWords, readBooking, refusalAnswer } from "./translate";

const text = locales[rootLocale].dict.booking;

export async function bookAction(formData: FormData): Promise<BookingAnswer> {
  const now = new Date();
  const input = readBooking(formData);
  // The form of who is connected has no phone: it is the one of the account (R100)
  const connected = formData.get("conectado") === "1";
  const accessToken = await readAccessToken();
  const visit = await readVisit();
  const result = await book(getDb(), { ...input, accessToken, connected }, now, visit);

  switch (result.status) {
    case "booked":
      return {
        status: "booked",
        ...bookedWords(result.appointment, input.customer.firstName, now),
        cancelText: cancelDeadlineText(result.appointment, now),
        nextCode: newLinkCode(),
      };
    case "too_many":
      if (connected) return { status: "confirm_again", message: text.accountTooMany };
      // R28 must not hold the visitor of the demo: the message brings a number to use
      return {
        status: "invalid",
        errors: { phone: text.tooMany(formatPhone(randomExamplePhone())) },
      };
    case "new_code":
      return { status: "confirm_again", message: text.newCode, code: result.code };
    case "disconnected":
      return { status: "confirm_again", message: text.disconnected };
    default:
      return refusalAnswer(result, text);
  }
}
