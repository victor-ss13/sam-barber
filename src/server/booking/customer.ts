// What the customer types (R4, R14, R66, R67). Pure functions, no database.
import { randomInt } from "node:crypto";
import { z } from "zod";
import { nameSchema } from "../input";

export type CustomerInput = {
  firstName: unknown;
  lastName: unknown;
  phone: unknown;
  email: unknown;
};
export type Customer = {
  firstName: string;
  lastName: string;
  phone: string; // 11 digits, with the area code
  email: string | null;
};

// Error codes are data. The words live in src/i18n/pt.ts
export type NameError = "required" | "too_long" | "control_chars";
export type CustomerErrors = {
  firstName?: NameError;
  lastName?: NameError;
  phone?: "required" | "invalid" | "not_example";
  email?: "invalid" | "not_example";
};

// R66: (11) 90000-0000 to (11) 90000-9999
const examplePhones = "1190000";
// R110: 0000 to 0099 belong to the example and to the shop, and are never drawn for a visitor
export const randomExamplePhone = () =>
  examplePhones + String(randomInt(100, 10_000)).padStart(4, "0");

// R67. Drawn too: the limit of codes is per contact, and the visitors would share one address
export const randomExampleEmail = () =>
  `pessoa${String(randomInt(10_000)).padStart(4, "0")}@example.com`;

// "11900001234" -> "(11) 90000-1234"
export const formatPhone = (phone: string) =>
  phone.replace(/^(\d{2})(\d{5})(\d{4})$/, "($1) $2-$3");

function phoneError(digits: string): CustomerErrors["phone"] {
  if (!digits) return "required";
  if (!/^\d{11}$/.test(digits)) return "invalid";
  return digits.startsWith(examplePhones) ? undefined : "not_example";
}

function emailError(email: string): CustomerErrors["email"] {
  if (!email) return undefined; // R14: optional
  if (email.length > 254 || !z.email().safeParse(email).success) return "invalid";
  return email.endsWith("@example.com") ? undefined : "not_example"; // R67
}

const asText = (value: unknown) => (typeof value === "string" ? value : "");

// Accepts what people write around the digits: parentheses, spaces and hyphens. R66
export function parsePhone(input: unknown) {
  const phone = asText(input).replace(/[\s()-]/g, "");
  return { phone, error: phoneError(phone) };
}

// Where the e-mail is the only contact, as in the entrance by e-mail (R47, R67)
export function parseEmail(input: unknown) {
  const email = asText(input).trim().toLowerCase();
  return { email, error: email ? emailError(email) : ("required" as const) };
}

export function parseCustomer(
  input: CustomerInput,
): { ok: true; customer: Customer } | { ok: false; errors: CustomerErrors } {
  const firstName = nameSchema.safeParse(input.firstName);
  const lastName = nameSchema.safeParse(input.lastName);
  const { phone, error: wrongPhone } = parsePhone(input.phone);
  const { email } = parseEmail(input.email);

  const errors: CustomerErrors = {
    // The message of each issue is the error code
    firstName: firstName.error?.issues[0].message as NameError | undefined,
    lastName: lastName.error?.issues[0].message as NameError | undefined,
    phone: wrongPhone,
    email: emailError(email),
  };
  if (!firstName.success || !lastName.success || errors.phone || errors.email) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    customer: {
      firstName: firstName.data,
      lastName: lastName.data,
      phone,
      email: email || null,
    },
  };
}
