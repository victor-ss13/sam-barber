// Rules of the service catalog (R1, R24, R27, R49, R50, R51).
// Plain functions that receive the database: the same role as a service class that receives
// a DbContext. Nothing here knows about HTTP, forms or Next.js.
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { getDb } from "../db/client";
import { service } from "../db/business-schema";
import { maxCents, parsePrice } from "./money";

export type Database = ReturnType<typeof getDb>;
export type Service = typeof service.$inferSelect;

// What the person typed, as text. The server parses it: it never trusts the screen.
export type ServiceInput = { name: string; duration: string; price: string };

// Error codes are data. The words that the person reads live in src/i18n/pt.ts.
// "rejected" means the database refused a value that this validation let through.
export type FieldErrors = {
  name?: "required" | "too_long" | "control_chars" | "rejected";
  duration?:
    "required" | "not_number" | "not_positive" | "not_multiple_of_15" | "too_large" | "rejected";
  price?: "required" | "invalid" | "too_large" | "rejected";
};

// Expected outcomes are return values. Only the unexpected is thrown.
export type CreateResult =
  | { status: "created"; service: Service }
  | { status: "invalid"; errors: FieldErrors }
  | { status: "duplicate_name" };
export type UpdateResult =
  | { status: "updated"; service: Service }
  | { status: "invalid"; errors: FieldErrors }
  | { status: "duplicate_name" }
  | { status: "not_found" };
export type SetActiveResult = { status: "updated"; service: Service } | { status: "not_found" };

// Technical limit (a very long text would break the index), not a business rule: see DOMAIN.md
export const maxNameLength = 200;
const slotMinutes = 15; // R24
const maxInteger = maxCents; // the same Postgres integer limit

const countCharacters = (text: string) => [...text].length;

const nameSchema = z
  .string({ error: "required" })
  // NFC so that "Ação" typed with a combining accent equals the precomposed one
  .transform((value) => value.trim().normalize("NFC"))
  .pipe(
    z
      .string()
      .min(1, "required")
      .refine((value) => countCharacters(value) <= maxNameLength, "too_long")
      // Tabs and line breaks inside the name would also break the database check
      .refine((value) => !/\p{Cc}/u.test(value), "control_chars"),
  );

// R50: the text must be only digits; negative, decimal or "45min" are not numbers here
const durationSchema = z
  .string({ error: "required" })
  .transform((value) => value.trim())
  .pipe(
    z
      .string()
      .min(1, "required")
      .regex(/^\d+$/, "not_number")
      .refine((value) => value.length <= 10 && Number(value) <= maxInteger, "too_large")
      .refine((value) => Number(value) > 0, "not_positive")
      .refine((value) => Number(value) % slotMinutes === 0, "not_multiple_of_15")
      .transform(Number),
  );

const priceSchema = z.string({ error: "required" }).transform((value, context) => {
  if (value.trim() === "") {
    context.issues.push({ code: "custom", message: "required", input: value });
    return z.NEVER;
  }
  const parsed = parsePrice(value);
  if (!parsed.ok) {
    context.issues.push({ code: "custom", message: parsed.reason, input: value });
    return z.NEVER;
  }
  return parsed.cents;
});

const inputSchema = z.object({ name: nameSchema, duration: durationSchema, price: priceSchema });

function parseInput(input: ServiceInput) {
  const result = inputSchema.safeParse(input);
  if (result.success) {
    const { name, duration, price } = result.data;
    return { ok: true, values: { name, durationMinutes: duration, priceCents: price } } as const;
  }
  // The message of each issue is the error code of its field (first issue wins)
  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const field = String(issue.path[0]);
    errors[field] ??= issue.message;
  }
  return { ok: false, errors: errors as FieldErrors } as const;
}

// A malformed id is "not found", not a server error: the id comes from the address bar.
// z.guid() has the format that Postgres accepts for uuid, so the query never fails on it.
const isId = (id: string) => z.guid().safeParse(id).success;

// R49 and the CHECKs are enforced by the database. Here its refusal becomes a result.
// Drizzle wraps the error of pg: the code and the constraint are in .cause.
function databaseRefusal(error: unknown) {
  const cause = (error instanceof Error ? (error.cause ?? error) : null) as {
    code?: string;
    constraint?: string;
  } | null;
  return cause ?? {};
}

const checkField: Record<string, keyof FieldErrors> = {
  service_name_trimmed_check: "name",
  service_duration_check: "duration",
  service_price_check: "price",
};

function toResult(
  error: unknown,
): { status: "duplicate_name" } | { status: "invalid"; errors: FieldErrors } {
  const { code, constraint = "" } = databaseRefusal(error);
  // Concurrency: two requests may both pass any "does the name exist?" query. Only the
  // unique index decides, so its violation is the one source of truth for R49.
  if (code === "23505" && constraint === "service_name_unique") return { status: "duplicate_name" };
  // A CHECK that the validation above should have caught: invalid data, not a 500
  if (code === "23514" && constraint in checkField) {
    return { status: "invalid", errors: { [checkField[constraint]]: "rejected" } };
  }
  throw error;
}

// Alphabetical, active and deactivated together (R27), no paging.
// Sorted here with pt-BR rules: the order of ORDER BY depends on the collation of each server.
export async function listServices(db: Database): Promise<Service[]> {
  const rows = await db.select().from(service).orderBy(asc(service.id));
  return rows.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

export async function findService(db: Database, id: string): Promise<Service | null> {
  if (!isId(id)) return null;
  const [row] = await db.select().from(service).where(eq(service.id, id));
  return row ?? null;
}

export async function createService(db: Database, input: ServiceInput): Promise<CreateResult> {
  const parsed = parseInput(input);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  try {
    const [row] = await db.insert(service).values(parsed.values).returning();
    return { status: "created", service: row };
  } catch (error) {
    return toResult(error);
  }
}

export async function updateService(
  db: Database,
  id: string,
  input: ServiceInput,
): Promise<UpdateResult> {
  if (!isId(id)) return { status: "not_found" };
  const parsed = parseInput(input);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  try {
    // Keeping its own name is fine: the unique index only compares with other rows
    const [row] = await db.update(service).set(parsed.values).where(eq(service.id, id)).returning();
    return row ? { status: "updated", service: row } : { status: "not_found" };
  } catch (error) {
    return toResult(error);
  }
}

// R27 and R51: a service is never deleted. It is deactivated, and it can be reactivated.
// There is no delete function on purpose.
export async function setServiceActive(
  db: Database,
  id: string,
  active: boolean,
): Promise<SetActiveResult> {
  if (!isId(id)) return { status: "not_found" };
  const [row] = await db.update(service).set({ active }).where(eq(service.id, id)).returning();
  return row ? { status: "updated", service: row } : { status: "not_found" };
}
