// R54: the access of a barber (a user of Better Auth linked in barber.user_id).
//
// The writes go straight to the tables of Better Auth with Drizzle: its API cannot take part
// in this transaction. The format is the one of db:create-admin: a user, and an account with
// provider "credential", account_id = user id and the hash of context.password.hash.
//
// The provisional password only exists in the return value of the two functions that make it.
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { barber } from "../db/business-schema";
import { databaseRefusal, withoutDetails } from "../db/errors";
import { account, session, user } from "../db/schema";
import { isId } from "../input";
import type { Database } from "./barbers";
import { generateProvisionalPassword } from "./provisional-password";

export type HashPassword = (password: string) => Promise<string>;

export type EmailError = "required" | "invalid";

export type CreateAccessResult =
  | { status: "created"; password: string }
  | { status: "invalid"; errors: { email: EmailError } }
  | { status: "email_taken" }
  | { status: "already_has_access" }
  | { status: "not_found" };
export type ChangeEmailResult =
  | { status: "updated" }
  | { status: "invalid"; errors: { email: EmailError } }
  | { status: "email_taken" }
  | { status: "no_access" }
  | { status: "not_found" };
export type NewPasswordResult =
  { status: "generated"; password: string } | { status: "no_access" } | { status: "not_found" };

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

// Lower case, as Better Auth stores it and searches for it at sign-in
function parseEmail(input: unknown) {
  const value = typeof input === "string" ? input.trim().toLowerCase() : "";
  if (!value) return { ok: false, error: "required" } as const;
  const valid = value.length <= 254 && z.email().safeParse(value).success;
  return valid ? ({ ok: true, value } as const) : ({ ok: false, error: "invalid" } as const);
}

// Every operation locks the barber row first: two requests for one barber run one at a time
async function lockBarber(tx: Transaction, id: string) {
  const [row] = await tx.select().from(barber).where(eq(barber.id, id)).for("update");
  return row;
}

// R106: the access of the demo has no password nor address to manage, not even by a real admin
async function isDemoUser(tx: Transaction, userId: string) {
  const [row] = await tx.select({ demo: user.demo }).from(user).where(eq(user.id, userId));
  return row?.demo !== false;
}

// The unique constraint of user.email is what decides, also against a simultaneous request.
// An existing user (customer, admin, anyone) is never turned into a barber.
function emailTaken(error: unknown): { status: "email_taken" } {
  const { code, constraint } = databaseRefusal(error);
  if (code === "23505" && constraint === "user_email_unique") return { status: "email_taken" };
  throw withoutDetails(error);
}

export async function createBarberAccess(
  db: Database,
  hashPassword: HashPassword,
  barberId: string,
  email: unknown,
): Promise<CreateAccessResult> {
  if (!isId(barberId)) return { status: "not_found" };
  const parsed = parseEmail(email);
  if (!parsed.ok) return { status: "invalid", errors: { email: parsed.error } };

  const password = generateProvisionalPassword();
  // Slow on purpose (scrypt): done before the transaction, not while holding the lock
  const hash = await hashPassword(password);
  try {
    return await db.transaction(async (tx) => {
      const row = await lockBarber(tx, barberId);
      if (!row) return { status: "not_found" } as const;
      if (row.userId) return { status: "already_has_access" } as const;

      const [created] = await tx
        .insert(user)
        .values({
          email: parsed.value,
          name: row.name,
          emailVerified: true,
          role: "barber",
          mustChangePassword: true,
        })
        .returning({ id: user.id });
      await tx.insert(account).values({
        userId: created.id,
        accountId: created.id,
        providerId: "credential",
        password: hash,
      });
      await tx.update(barber).set({ userId: created.id }).where(eq(barber.id, barberId));
      return { status: "created", password } as const;
    });
  } catch (error) {
    return emailTaken(error);
  }
}

export async function changeBarberEmail(
  db: Database,
  barberId: string,
  email: unknown,
): Promise<ChangeEmailResult> {
  if (!isId(barberId)) return { status: "not_found" };
  const parsed = parseEmail(email);
  if (!parsed.ok) return { status: "invalid", errors: { email: parsed.error } };
  try {
    return await db.transaction(async (tx) => {
      const row = await lockBarber(tx, barberId);
      if (!row) return { status: "not_found" } as const;
      if (!row.userId || (await isDemoUser(tx, row.userId))) {
        return { status: "no_access" } as const;
      }

      await tx
        .update(user)
        .set({ email: parsed.value })
        .where(and(eq(user.id, row.userId), eq(user.role, "barber")));
      await tx.delete(session).where(eq(session.userId, row.userId));
      return { status: "updated" } as const;
    });
  } catch (error) {
    return emailTaken(error);
  }
}

export async function newProvisionalPassword(
  db: Database,
  hashPassword: HashPassword,
  barberId: string,
): Promise<NewPasswordResult> {
  if (!isId(barberId)) return { status: "not_found" };
  const password = generateProvisionalPassword();
  const hash = await hashPassword(password);
  try {
    return await db.transaction(async (tx) => {
      const row = await lockBarber(tx, barberId);
      if (!row) return { status: "not_found" } as const;
      if (!row.userId || (await isDemoUser(tx, row.userId))) {
        return { status: "no_access" } as const;
      }

      const changed = await tx
        .update(account)
        .set({ password: hash })
        .where(and(eq(account.userId, row.userId), eq(account.providerId, "credential")))
        .returning({ id: account.id });
      // Never answer with a password that opens nothing
      if (changed.length !== 1) throw new Error("barber access without a credential");
      await tx
        .update(user)
        .set({ mustChangePassword: true })
        .where(and(eq(user.id, row.userId), eq(user.role, "barber")));
      await tx.delete(session).where(eq(session.userId, row.userId));
      return { status: "generated", password } as const;
    });
  } catch (error) {
    throw withoutDetails(error);
  }
}
