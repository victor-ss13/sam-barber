// Money is always an integer number of cents. These functions work on the text itself:
// there is no parseFloat and no multiplication by 100, so 19,90 can never become 1989.

// Largest value of a Postgres integer. A technical limit of the column, not a business rule.
export const maxCents = 2_147_483_647;

// Whole part: digits without a leading zero, or groups of thousands ("1.250").
// Thousands dots are accepted only together with a comma ("1.250,90"): "1.250" alone could
// be read as one reais and a quarter by someone used to the dot as decimal separator.
const withThousands = /^[1-9]\d{0,2}(?:\.\d{3})+,\d{1,2}$/;
const plain = /^(?:0|[1-9]\d*)(?:,\d{1,2})?$/;

export type PriceParse =
  { ok: true; cents: number } | { ok: false; reason: "invalid" | "too_large" };

export function parsePrice(text: string): PriceParse {
  const value = text.trim();
  if (!plain.test(value) && !withThousands.test(value)) return { ok: false, reason: "invalid" };

  const [reais, fraction = ""] = value.replaceAll(".", "").split(",");
  // Digits are concatenated as text; Number() only sees the final integer of cents
  const digits = reais + fraction.padEnd(2, "0");
  if (digits.length > 10) return { ok: false, reason: "too_large" };
  const cents = Number(digits);
  return cents > maxCents ? { ok: false, reason: "too_large" } : { ok: true, cents };
}

// 125090 -> "R$ 1.250,90"
export function formatPrice(cents: number): string {
  return `R$ ${formatPriceInput(cents).replace(/\B(?=(\d{3})+(?=,))/g, ".")}`;
}

// 5000 -> "R$ 50", 5050 -> "R$ 50,50": the price list of the public site.
// The space does not break, so "R$" never stays alone at the end of a line
export const formatShortPrice = (cents: number) =>
  formatPrice(cents).replace(/,00$/, "").replace(" ", "\u00a0");

// 125090 -> "1250,90": what the edit form shows, and parsePrice reads back
export function formatPriceInput(cents: number): string {
  const text = String(cents).padStart(3, "0");
  return `${text.slice(0, -2)},${text.slice(-2)}`;
}
