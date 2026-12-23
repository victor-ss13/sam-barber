// Validation shared by the registers (services, barbers)
import { z } from "zod";

// Technical limit (a very long text would break the unique index), not a business rule
export const maxNameLength = 200;

export const nameSchema = z
  .string({ error: "required" })
  // NFC so that "Ação" typed with a combining accent equals the precomposed one
  .transform((value) => value.trim().normalize("NFC"))
  .pipe(
    z
      .string()
      .min(1, "required")
      .refine((value) => [...value].length <= maxNameLength, "too_long")
      // Tabs and line breaks inside the name would also break the database check
      .refine((value) => !/\p{Cc}/u.test(value), "control_chars"),
  );

// A malformed id is "not found", not a server error: the id comes from the address bar.
// z.guid() has the format that Postgres accepts for uuid, so the query never fails on it.
export const isId = (id: unknown): id is string => z.guid().safeParse(id).success;
