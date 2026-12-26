// What the screens that ask for a code receive. The words are already written here
import { locales, rootLocale } from "@/i18n/locales";
import type { LimitResult } from "@/server/customer/codes";

const text = locales[rootLocale].dict.customer.entry;

export type CodeAnswer =
  | { status: "invalid" | "too_many" | "unavailable"; error: string }
  | { status: "wait"; error: string; seconds: number }
  // R45: the simulated message, only here
  | { status: "sent"; message: string; seconds: number };

export function codeRefusal(result: LimitResult) {
  if (result.status === "too_many") return { status: "too_many" as const, error: text.tooMany };
  if (result.status === "visitor_limit") {
    return { status: "too_many" as const, error: text.visitorLimit };
  }
  if (result.status === "unavailable") {
    return { status: "unavailable" as const, error: text.unavailable };
  }
  const { seconds } = result;
  return { status: "wait" as const, error: text.wait(seconds), seconds };
}
