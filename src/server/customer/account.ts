// The account of a customer (R41, R43, R46, R97, R98, R103). Who it is comes from the access of
// the cookie, never from the browser. Changing phone and e-mail, which need codes: contacts.ts
import { and, asc, eq, gt, isNull, inArray } from "drizzle-orm";
import { parseCustomer, type CustomerErrors } from "../booking/customer";
import { isLinkCode } from "../booking/link-code";
import { lockPhones } from "../booking/locks";
import type { Database, Reader, Writer } from "../booking/offer";
import { appointment, customerAccess, customerAccount } from "../db/business-schema";
import { withoutDetails } from "../db/errors";
import { nameSchema } from "../input";
import { endAccess, findAccess, hashToken, startAccess, type NewAccess } from "./access";

export type NameInput = { firstName: unknown; lastName: unknown };
export type Profile = {
  firstName: string;
  lastName: string;
  phone: string;
  email: string | null;
  emailConfirmed: boolean;
};
type NoAccess = { status: "no_access" };

// The account of whoever is connected. The only place where its data is read for the screen
export async function findProfile(db: Reader, token: unknown, now: Date): Promise<Profile | null> {
  const access = await findAccess(db, token, now);
  if (access?.kind !== "account") return null;
  try {
    const [found] = await db
      .select({
        firstName: customerAccount.firstName,
        lastName: customerAccount.lastName,
        phone: customerAccount.phone,
        email: customerAccount.email,
        emailConfirmedAt: customerAccount.emailConfirmedAt,
      })
      .from(customerAccount)
      .where(eq(customerAccount.id, access.accountId));
    if (!found) return null;
    const { emailConfirmedAt, ...profile } = found;
    return { ...profile, emailConfirmed: emailConfirmedAt !== null };
  } catch (error) {
    throw withoutDetails(error);
  }
}

// The row of the account, locked, if the token still opens it: it is read again after the lock,
// because a change of number disconnects the other devices while this one waits
export async function lockAccount(tx: Writer, token: unknown, now: Date) {
  const access = await findAccess(tx, token, now);
  if (access?.kind !== "account") return null;
  const [locked] = await tx
    .select()
    .from(customerAccount)
    .where(eq(customerAccount.id, access.accountId))
    .for("update");
  return locked && (await findAccess(tx, token, now)) ? locked : null;
}

// R98: the scheduled ones of the phone that have not started, in the order of the id (locks.ts)
async function joinAppointments(tx: Writer, accountId: string, phone: string, now: Date) {
  const rows = await tx
    .select({ id: appointment.id })
    .from(appointment)
    .where(
      and(
        eq(appointment.customerPhone, phone),
        eq(appointment.status, "scheduled"),
        gt(appointment.startsAt, now),
        isNull(appointment.customerAccountId),
      ),
    )
    .orderBy(asc(appointment.id))
    .for("update");
  if (!rows.length) return;
  await tx
    .update(appointment)
    .set({ customerAccountId: accountId })
    .where(
      inArray(
        appointment.id,
        rows.map((row) => row.id),
      ),
    );
}

export type CreateAccountResult =
  | NoAccess
  | { status: "invalid"; errors: CustomerErrors }
  // Already connected: the same form sent again after the answer arrived
  | { status: "connected" }
  // "entered": the phone already had an account, and nothing in it changed (R97)
  | ({ status: "created" | "entered" } & NewAccess);

// R41. The phone is the one of the access, which proved it. The access gives way to a new one
export async function createAccount(
  db: Database,
  token: unknown,
  input: NameInput & { email: unknown },
  now: Date,
): Promise<CreateAccountResult> {
  const access = await findAccess(db, token, now);
  if (!access || !isLinkCode(token)) return { status: "no_access" };
  if (access.kind === "account") return { status: "connected" };
  const { phone } = access;
  const parsed = parseCustomer({ ...input, phone });
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  const { firstName, lastName, email } = parsed.customer;

  try {
    return await db.transaction(async (tx): Promise<CreateAccountResult> => {
      await lockPhones(tx, phone);
      const [mine] = await tx
        .select({ id: customerAccess.id })
        .from(customerAccess)
        .where(
          and(eq(customerAccess.tokenHash, hashToken(token)), gt(customerAccess.expiresAt, now)),
        )
        .for("update");
      if (!mine) return { status: "no_access" };

      const [existing] = await tx
        .select({ id: customerAccount.id })
        .from(customerAccount)
        .where(eq(customerAccount.phone, phone))
        .for("update");
      let accountId = existing?.id;
      if (!accountId) {
        [{ id: accountId }] = await tx
          .insert(customerAccount)
          .values({ firstName, lastName, phone, email, createdAt: now })
          .returning({ id: customerAccount.id });
        await joinAppointments(tx, accountId, phone, now);
      }
      await endAccess(tx, token);
      const started = await startAccess(tx, { accountId }, now);
      return { status: existing ? "entered" : "created", ...started };
    });
  } catch (error) {
    throw withoutDetails(error);
  }
}

export type NameErrors = Pick<CustomerErrors, "firstName" | "lastName">;

export async function updateName(
  db: Database,
  token: unknown,
  input: NameInput,
  now: Date,
): Promise<NoAccess | { status: "invalid"; errors: NameErrors } | { status: "updated" }> {
  const firstName = nameSchema.safeParse(input.firstName);
  const lastName = nameSchema.safeParse(input.lastName);
  const access = await findAccess(db, token, now);
  if (access?.kind !== "account") return { status: "no_access" };
  if (!firstName.success || !lastName.success) {
    return {
      status: "invalid",
      errors: {
        firstName: firstName.error?.issues[0].message as NameErrors["firstName"],
        lastName: lastName.error?.issues[0].message as NameErrors["lastName"],
      },
    };
  }
  try {
    const changed = await db
      .update(customerAccount)
      .set({ firstName: firstName.data, lastName: lastName.data })
      .where(eq(customerAccount.id, access.accountId))
      .returning({ id: customerAccount.id });
    return changed.length ? { status: "updated" } : { status: "no_access" };
  } catch (error) {
    throw withoutDetails(error);
  }
}

// R43 and R103: the account and every device go. The appointments stay as they were booked
export async function deleteAccount(
  db: Database,
  token: unknown,
  now: Date,
): Promise<NoAccess | { status: "deleted" }> {
  try {
    // Again if the phone changed between reading it and locking it
    for (;;) {
      const access = await findAccess(db, token, now);
      if (access?.kind !== "account") return { status: "no_access" };
      const result = await db.transaction(async (tx) => {
        await lockPhones(tx, access.phone);
        const account = await lockAccount(tx, token, now);
        if (!account) return { status: "no_access" as const };
        if (account.phone !== access.phone) return null;

        // Locked in the order of the id before the database empties their column
        await tx
          .select({ id: appointment.id })
          .from(appointment)
          .where(eq(appointment.customerAccountId, account.id))
          .orderBy(asc(appointment.id))
          .for("update");
        // The ones without an account of this phone too: every device is disconnected
        await tx.delete(customerAccess).where(eq(customerAccess.phone, account.phone));
        await tx.delete(customerAccount).where(eq(customerAccount.id, account.id));
        return { status: "deleted" as const };
      });
      if (result) return result;
    }
  } catch (error) {
    throw withoutDetails(error);
  }
}
