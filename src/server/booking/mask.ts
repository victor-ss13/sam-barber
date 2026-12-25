// R33 and R76: the only place that turns the data of a customer into what the staff sees.
// The types have no field for the full last name or phone, so a screen cannot ask for them.

const hidden = "•••"; // always three: the length of the name is not shown either

export type MaskedName = { firstWord: string; lastInitial: string; masked: string };
export type MaskedPhone = { lastDigits: string; masked: string };

const letters = new Intl.Segmenter("pt-BR", { granularity: "grapheme" });

// One word only: some people type the whole name in the first field
export const firstWordOf = (firstName: string) => firstName.trim().split(/\s+/)[0];

export function maskName(firstName: string, lastName: string): MaskedName {
  const firstWord = firstWordOf(firstName);
  // The first letter as a person sees it: lastName[0] would cut an emoji or an accent in half
  const [first] = letters.segment(lastName);
  const lastInitial = first?.segment ?? "";
  return { firstWord, lastInitial, masked: `${firstWord} ${lastInitial}${hidden}` };
}

// The database only holds 11 digits, with the area code
export function maskPhone(phone: string): MaskedPhone {
  const lastDigits = phone.slice(-2);
  return { lastDigits, masked: `(${phone.slice(0, 2)}) ${phone[2]}••••-••${lastDigits}` };
}
