import { expect, test } from "vitest";
import {
  formatPhone,
  parseCustomer,
  randomExampleEmail,
  randomExamplePhone,
} from "@/server/booking/customer";
import { hashLinkCode, isLinkCode, newLinkCode } from "@/server/booking/link-code";

const parse = (overrides: Record<string, unknown> = {}) =>
  parseCustomer({
    firstName: "Pessoa",
    lastName: "Exemplo",
    phone: "11900000000",
    email: "",
    ...overrides,
  });
const errors = (overrides: Record<string, unknown>) => {
  const result = parse(overrides);
  return result.ok ? {} : result.errors;
};
const customer = (overrides: Record<string, unknown>) => {
  const result = parse(overrides);
  if (!result.ok) throw new Error(JSON.stringify(Object.keys(result.errors)));
  return result.customer;
};

test("R4: first name, last name and phone are required, and the errors come together", () => {
  expect(errors({ firstName: " ", lastName: "", phone: "", email: "x" })).toEqual({
    firstName: "required",
    lastName: "required",
    phone: "required",
    email: "invalid",
  });
  expect(errors({ firstName: null, lastName: undefined, phone: 11900000000, email: null })).toEqual(
    {
      firstName: "required",
      lastName: "required",
      phone: "required",
    },
  );
});

test("R4: names have the same guarantees of the other registers", () => {
  expect(customer({ firstName: "  Ana  ", lastName: "A\u0301vila" })).toMatchObject({
    firstName: "Ana",
    lastName: "Ávila",
  });
  expect(customer({ firstName: "a".repeat(200) }).firstName).toHaveLength(200);
  expect(errors({ firstName: "a".repeat(201), lastName: "a\tb" })).toEqual({
    firstName: "too_long",
    lastName: "control_chars",
  });
});

test("R14: the e-mail is optional", () => {
  expect(customer({ email: "" }).email).toBeNull();
  expect(customer({ email: "   " }).email).toBeNull();
  expect(customer({ email: undefined }).email).toBeNull();
});

test("R66: only (11) 90000-0000 to (11) 90000-9999, kept in one format", () => {
  for (const typed of ["11900001234", "(11) 90000-1234", "11 90000 1234", " (11)90000-1234 "]) {
    expect(customer({ phone: typed }).phone, typed).toBe("11900001234");
  }
  expect(customer({ phone: "(11) 90000-0000" }).phone).toBe("11900000000");
  expect(customer({ phone: "(11) 90000-9999" }).phone).toBe("11900009999");
  for (const phone of ["11900010000", "11899999999", "21900000000", "11990000000"]) {
    expect(errors({ phone }), phone).toEqual({ phone: "not_example" });
  }
  for (const phone of ["1190000000", "119000000000", "+5511900000000", "abc", "11.90000.0000"]) {
    expect(errors({ phone }), phone).toEqual({ phone: "invalid" });
  }
});

test("R66: the drawn number is always accepted", () => {
  const drawn = Array.from({ length: 500 }, randomExamplePhone);
  expect(drawn.every((phone) => parse({ phone: formatPhone(phone) }).ok)).toBe(true);
  expect(new Set(drawn).size).toBeGreaterThan(400);
  expect(formatPhone("11900001234")).toBe("(11) 90000-1234");
});

test("R67: the drawn e-mail is always accepted, and changes from one draw to the next", () => {
  const drawn = Array.from({ length: 500 }, randomExampleEmail);
  expect(drawn.every((email) => /^pessoa\d{4}@example\.com$/.test(email))).toBe(true);
  expect(drawn.every((email) => customer({ email }).email === email)).toBe(true);
  expect(new Set(drawn).size).toBeGreaterThan(400);
});

test("R67: the e-mail must end in @example.com", () => {
  expect(customer({ email: " Ana@Example.COM " }).email).toBe("ana@example.com");
  for (const email of ["ana@gmail.com", "ana@sub.example.com", "ana@example.com.br"]) {
    expect(errors({ email }), email).toEqual({ email: "not_example" });
  }
  for (const email of [
    "ana",
    "@example.com",
    "a b@example.com",
    `${"a".repeat(250)}@example.com`,
  ]) {
    expect(errors({ email }), email).toEqual({ email: "invalid" });
  }
});

test("R64: the code has 32 random bytes in base64url, and only that format is accepted", () => {
  const codes = Array.from({ length: 200 }, newLinkCode);
  expect(codes.every(isLinkCode)).toBe(true);
  expect(new Set(codes).size).toBe(200);
  expect(Buffer.from(codes[0], "base64url")).toHaveLength(32);
  for (const bad of [
    "",
    "a".repeat(42),
    "a".repeat(44),
    "a".repeat(42) + "=",
    " ".repeat(43),
    null,
  ]) {
    expect(isLinkCode(bad)).toBe(false);
  }
  expect(hashLinkCode("abc")).toBe(
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});
