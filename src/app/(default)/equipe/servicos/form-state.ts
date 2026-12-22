import type { FieldErrors } from "@/server/catalog/services";

// What the form needs to draw itself again after an action: the typed text and the errors.
// Kept outside actions.ts because a "use server" file can only export async functions.
export type FormValues = { name: string; duration: string; price: string };

export type FormErrors = {
  name?: NonNullable<FieldErrors["name"]> | "duplicate";
  duration?: FieldErrors["duration"];
  price?: FieldErrors["price"];
};

export type FormState = { values: FormValues; errors: FormErrors };
