import { expect, test } from "vitest";
import { formatPrice, formatPriceInput, parsePrice } from "@/server/catalog/money";

const cents = (text: string) => {
  const result = parsePrice(text);
  return result.ok ? result.cents : result.reason;
};

test("R1: the price text becomes integer cents", () => {
  expect(cents("50")).toBe(5000);
  expect(cents("50,00")).toBe(5000);
  expect(cents("50,5")).toBe(5050);
  expect(cents("0")).toBe(0);
  expect(cents("0,05")).toBe(5);
  expect(cents("1.250,90")).toBe(125090);
  expect(cents("1250,90")).toBe(125090);
  expect(cents("  35  ")).toBe(3500);
});

test("R1: 19,90 is exactly 1990 cents (the float trap 19.9 * 100 = 1989.9999)", () => {
  expect(19.9 * 100).not.toBe(1990);
  expect(cents("19,90")).toBe(1990);
  // other values where the float calculation also fails
  expect(cents("1,15")).toBe(115);
  expect(cents("8,20")).toBe(820);
  expect(cents("0,29")).toBe(29);
});

test("R1: ambiguous, negative or too precise text is refused", () => {
  for (const text of [
    "",
    "  ",
    "abc",
    "R$ 50",
    "-50",
    "-0,50",
    "+50",
    "50,",
    ",50",
    "50,123",
    "50.00", // dot as decimal separator
    "1.5",
    "19.90",
    "1.250", // thousands dot without comma: could be read as 1,25
    "1.25,00",
    "1.2500,00",
    "01",
    "1e3",
    "1 250,00",
    "５０", // full-width digits
  ]) {
    expect(cents(text), JSON.stringify(text)).toBe("invalid");
  }
});

test("R1: the value must fit the integer of the database", () => {
  expect(cents("21474836,47")).toBe(2147483647);
  expect(cents("21474836,48")).toBe("too_large");
  expect(cents("99999999999999999999")).toBe("too_large");
});

test("R1: the price is shown in reais and read back without loss", () => {
  expect(formatPrice(125090)).toBe("R$ 1.250,90");
  expect(formatPrice(1990)).toBe("R$ 19,90");
  expect(formatPrice(5)).toBe("R$ 0,05");
  expect(formatPrice(0)).toBe("R$ 0,00");
  expect(formatPrice(100000000)).toBe("R$ 1.000.000,00");
  expect(formatPriceInput(125090)).toBe("1250,90");
  for (const value of [0, 5, 99, 100, 1990, 125090, 2147483647]) {
    expect(cents(formatPriceInput(value))).toBe(value);
    expect(cents(formatPrice(value).replace("R$ ", ""))).toBe(value);
  }
});
