// The answer of the booking to the screen. The words are already written: the texts of pt.ts that
// are functions cannot be sent to the browser
export type CustomerField = "firstName" | "lastName" | "phone" | "email";

export type BookingAnswer =
  | {
      status: "booked";
      summary: string;
      cancelText: string | null; // null with less than 2 hours (R20)
      messages: { title: string; text: string }[]; // simulated (R32)
      nextCode: string; // for another booking from the same page
    }
  | { status: "invalid"; errors: Partial<Record<CustomerField, string>> }
  // Another step has to be chosen again. What was typed stays in the memory of the page
  | { status: "choose_again"; step: 1 | 2 | 3; message: string }
  // The same form, with something new to read before confirming again
  | {
      status: "confirm_again";
      message: string;
      seen?: { priceCents: number; durationMinutes: number; price: string };
      shortNotice?: true;
      code?: string;
    };
