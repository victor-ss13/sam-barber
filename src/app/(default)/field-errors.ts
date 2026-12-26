// The words of the refused fields of a person
import { locales, rootLocale } from "@/i18n/locales";
import type { CustomerErrors } from "@/server/booking/customer";
import type { CustomerField } from "./agendar/form-state";

const text = locales[rootLocale].dict.booking.fieldErrors;

export type FieldErrors = Partial<Record<CustomerField, string>>;

export function fieldErrors(errors: CustomerErrors): FieldErrors {
  const found: FieldErrors = {};
  if (errors.firstName) found.firstName = text.firstName[errors.firstName];
  if (errors.lastName) found.lastName = text.lastName[errors.lastName];
  if (errors.phone) found.phone = text.phone[errors.phone];
  if (errors.email) found.email = text.email[errors.email];
  return found;
}
