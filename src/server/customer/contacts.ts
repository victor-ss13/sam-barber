// The changes of an account that need a code: the e-mail (R102) and the phone (R48, R101).
import { and, asc, eq, gt, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { parseEmail, parsePhone } from "../booking/customer";
import { isLinkCode } from "../booking/link-code";
import { lockPhones } from "../booking/locks";
import type { Database } from "../booking/offer";
import { appointment, customerAccess, customerAccount } from "../db/business-schema";
import { databaseRefusal, withoutDetails } from "../db/errors";
import { findAccess, hashToken } from "./access";
import { lockAccount } from "./account";
import {
  lockContacts,
  readCode,
  sendCodes,
  useCodes,
  type LimitResult,
  type Subject,
} from "./codes";

type NoAccess = { status: "no_access" };
type Invalid = { status: "invalid"; error: "required" | "invalid" | "not_example" };

async function findAccount(db: Database, token: unknown, now: Date) {
  const access = await findAccess(db, token, now);
  if (access?.kind !== "account") return null;
  try {
    const [found] = await db
      .select()
      .from(customerAccount)
      .where(eq(customerAccount.id, access.accountId));
    return found ?? null;
  } catch (error) {
    throw withoutDetails(error);
  }
}

// R39: whether another account has this e-mail is only said after the right code
export async function requestEmailChange(
  db: Database,
  secret: string,
  token: unknown,
  input: unknown,
  now: Date,
): Promise<NoAccess | Invalid | LimitResult | { status: "sent"; email: string; code: string }> {
  const account = await findAccount(db, token, now);
  if (!account) return { status: "no_access" };
  const { email, error } = parseEmail(input);
  if (error) return { status: "invalid", error };
  const subject: Subject = { purpose: "confirm_email", contact: email, accountId: account.id };
  const result = await sendCodes(db, secret, [subject], now);
  return result.status === "sent" ? { status: "sent", email, code: result.codes[0] } : result;
}

export type EmailChangeResult = { status: "no_access" | "wrong" | "taken" | "confirmed" };

// R102: the address of the account only changes here, already confirmed
export async function confirmEmail(
  db: Database,
  secret: string,
  token: unknown,
  input: { email: unknown; code: unknown },
  now: Date,
): Promise<EmailChangeResult> {
  const account = await findAccount(db, token, now);
  if (!account) return { status: "no_access" };
  const { email, error } = parseEmail(input.email);
  const code = readCode(input.code);
  if (error || !code) return { status: "wrong" };

  try {
    return await db.transaction(async (tx): Promise<EmailChangeResult> => {
      await lockContacts(tx, email);
      const mine = await lockAccount(tx, token, now);
      if (!mine) return { status: "no_access" };
      const subject: Subject = { purpose: "confirm_email", contact: email, accountId: mine.id };
      if (!(await useCodes(tx, secret, [{ subject, code }], now))) return { status: "wrong" };

      // Every confirmation of this address passes by the lock of the contact
      const [other] = await tx
        .select({ id: customerAccount.id })
        .from(customerAccount)
        .where(
          and(
            eq(sql`lower(${customerAccount.email})`, email),
            isNotNull(customerAccount.emailConfirmedAt),
            ne(customerAccount.id, mine.id),
          ),
        );
      if (other) return { status: "taken" };
      await tx
        .update(customerAccount)
        .set({ email, emailConfirmedAt: now })
        .where(eq(customerAccount.id, mine.id));
      return { status: "confirmed" };
    });
  } catch (error) {
    // The database has the last word
    const { code: refusal, constraint } = databaseRefusal(error);
    if (refusal === "23505" && constraint === "customer_account_confirmed_email_unique") {
      return { status: "taken" };
    }
    throw withoutDetails(error);
  }
}

// R48: where the second code goes, chosen by the customer
export type Proof = "phone" | "email";
type Account = NonNullable<Awaited<ReturnType<typeof findAccount>>>;

const proofContact = (account: Account, proof: unknown) => {
  if (proof === "phone") return account.phone;
  return proof === "email" && account.emailConfirmedAt ? account.email!.toLowerCase() : null;
};

const phoneSubjects = (accountId: string, ...contacts: [string, string]): [Subject, Subject] => [
  { purpose: "change_phone", contact: contacts[0], accountId },
  { purpose: "change_phone", contact: contacts[1], accountId },
];

export async function requestPhoneChange(
  db: Database,
  secret: string,
  token: unknown,
  input: { phone: unknown; proof: unknown },
  now: Date,
): Promise<
  | NoAccess
  | Invalid
  | LimitResult
  | { status: "same" | "no_email" }
  | { status: "sent"; phone: string; contact: string; newCode: string; proofCode: string }
> {
  const account = await findAccount(db, token, now);
  if (!account) return { status: "no_access" };
  const { phone, error } = parsePhone(input.phone);
  if (error) return { status: "invalid", error };
  if (phone === account.phone) return { status: "same" };
  const contact = proofContact(account, input.proof);
  if (!contact) return { status: "no_email" };
  const subjects = phoneSubjects(account.id, phone, contact);
  const result = await sendCodes(db, secret, subjects, now);
  if (result.status !== "sent") return result;
  const [newCode, proofCode] = result.codes;
  return { status: "sent", phone, contact, newCode, proofCode };
}

export type PhoneChangeResult = {
  status: "no_access" | "wrong" | "same" | "taken" | "changed";
};

// R101. One wrong code of the two has the same answer, and spends an attempt of both
export async function changePhone(
  db: Database,
  secret: string,
  token: unknown,
  input: { phone: unknown; proof: unknown; newCode: unknown; proofCode: unknown },
  now: Date,
): Promise<PhoneChangeResult> {
  const account = await findAccount(db, token, now);
  if (!account || !isLinkCode(token)) return { status: "no_access" };
  const { phone, error } = parsePhone(input.phone);
  if (!error && phone === account.phone) return { status: "same" };
  const contact = proofContact(account, input.proof);
  const newCode = readCode(input.newCode);
  const proofCode = readCode(input.proofCode);
  if (error || !contact || !newCode || !proofCode) return { status: "wrong" };

  try {
    return await db.transaction(async (tx): Promise<PhoneChangeResult> => {
      await lockContacts(tx, phone, contact);
      await lockPhones(tx, account.phone, phone);
      const mine = await lockAccount(tx, token, now);
      if (!mine) return { status: "no_access" };
      // Changed in another tab while this one waited: the codes were for what is not there anymore
      if (mine.phone !== account.phone || proofContact(mine, input.proof) !== contact) {
        return { status: "wrong" };
      }
      const [newSubject, proofSubject] = phoneSubjects(mine.id, phone, contact);
      const tries = [
        { subject: newSubject, code: newCode },
        { subject: proofSubject, code: proofCode },
      ];
      if (!(await useCodes(tx, secret, tries, now))) return { status: "wrong" };

      const [taken] = await tx
        .select({ id: customerAccount.id })
        .from(customerAccount)
        .where(eq(customerAccount.phone, phone));
      if (taken) return { status: "taken" };

      // The future ones of the account take the new number, and the ones of that number join it
      const rows = await tx
        .select({ id: appointment.id })
        .from(appointment)
        .where(
          and(
            eq(appointment.status, "scheduled"),
            gt(appointment.startsAt, now),
            or(
              eq(appointment.customerAccountId, mine.id),
              and(eq(appointment.customerPhone, phone), isNull(appointment.customerAccountId)),
            ),
          ),
        )
        .orderBy(asc(appointment.id))
        .for("update");
      if (rows.length) {
        await tx
          .update(appointment)
          .set({ customerPhone: phone, customerAccountId: mine.id })
          .where(
            inArray(
              appointment.id,
              rows.map((row) => row.id),
            ),
          );
      }
      await tx.update(customerAccount).set({ phone }).where(eq(customerAccount.id, mine.id));
      // Every other device is disconnected, also the ones without an account of the two numbers
      await tx
        .delete(customerAccess)
        .where(
          and(
            ne(customerAccess.tokenHash, hashToken(token)),
            or(
              eq(customerAccess.accountId, mine.id),
              inArray(customerAccess.phone, [mine.phone, phone]),
            ),
          ),
        );
      return { status: "changed" };
    });
  } catch (error) {
    throw withoutDetails(error);
  }
}
