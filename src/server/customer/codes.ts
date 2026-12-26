// The code that a customer receives by WhatsApp or e-mail, simulated (R32, R36 to R39, R45, R93,
// R104), and the entrance with it.
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gt, isNotNull, lt, lte, sql } from "drizzle-orm";
import { parseEmail, parsePhone } from "../booking/customer";
import { lockPhones } from "../booking/locks";
import type { Database, Reader, Writer } from "../booking/offer";
import { customerAccess, customerAccount, verificationCode } from "../db/business-schema";
import { withoutDetails } from "../db/errors";
import { countVisit, type Visit } from "../demo/limit";
import { isDemoMode } from "../env";
import { startAccess, type NewAccess } from "./access";

export const codeMinutes = 5; // R38
export const secondsBetweenCodes = 60;
export const codesPerHour = 5;
const maxAttempts = 5;

// What a code was asked for (R104). With the account, it goes into the HMAC: a code to confirm an
// e-mail does not open an account, and the one of an account does not work in another
export type Subject = {
  purpose: "enter" | "confirm_email" | "change_phone";
  contact: string; // the phone, or the e-mail in small letters
  accountId?: string;
};

// unavailable: R105, there is no sending of codes outside the demo. visitor_limit: R108
export type LimitResult =
  | { status: "wait"; seconds: number }
  | { status: "too_many" }
  | { status: "visitor_limit" }
  | { status: "unavailable" };

// A key of its own, so that this use of the secret says nothing about the others
const keyOf = (secret: string) => createHmac("sha256", secret).update("customer-code").digest();
const hashCode = (secret: string, { purpose, accountId, contact }: Subject, code: string) =>
  createHmac("sha256", keyOf(secret))
    .update(`${purpose}:${accountId ?? ""}:${contact}:${code}`)
    .digest("hex");

// One queue per contact for asking and for checking. There is no row to lock before the first
// code, so the lock is on a number made from the contact. Always before the locks of locks.ts
export async function lockContacts(tx: Reader, ...contacts: string[]) {
  for (const contact of [...new Set(contacts)].sort()) {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`customer-code:${contact}`}, 0))`,
    );
  }
}

const secondsAfter = (date: Date, seconds: number) => new Date(date.getTime() + seconds * 1000);

// What is old, of any contact. "skip locked": it never waits for another request, so two
// cleanings, or a cleaning and a check, cannot lock each other
async function clean(db: Database, now: Date) {
  const yesterday = secondsAfter(now, -24 * 60 * 60);
  await db.execute(sql`delete from ${verificationCode} where id in (
    select id from ${verificationCode} where ${lt(verificationCode.createdAt, yesterday)}
    for update skip locked)`);
  await db.execute(sql`delete from ${customerAccess} where id in (
    select id from ${customerAccess} where ${lte(customerAccess.expiresAt, now)}
    for update skip locked)`);
}

// R38 and R104: the limits count every code of the contact, whatever it was for
async function limitOf(tx: Reader, contact: string, now: Date): Promise<LimitResult | null> {
  const lastHour = await tx
    .select({ createdAt: verificationCode.createdAt })
    .from(verificationCode)
    .where(
      and(
        eq(verificationCode.contact, contact),
        gt(verificationCode.createdAt, secondsAfter(now, -60 * 60)),
      ),
    )
    .orderBy(desc(verificationCode.createdAt));

  if (lastHour.length) {
    const free = secondsAfter(lastHour[0].createdAt, secondsBetweenCodes);
    // A request that arrived before the one that got the lock first would count more
    const seconds = Math.min(
      Math.ceil((free.getTime() - now.getTime()) / 1000),
      secondsBetweenCodes,
    );
    if (seconds > 0) return { status: "wait", seconds };
  }
  return lastHour.length >= codesPerHour ? { status: "too_many" } : null;
}

// One code for each subject, or none at all. R39: nothing here looks at appointments or accounts
export async function sendCodes(
  db: Database,
  secret: string,
  subjects: Subject[],
  now: Date,
  visit?: Visit,
): Promise<LimitResult | { status: "sent"; codes: string[] }> {
  // R105: before anything is written
  if (!isDemoMode()) return { status: "unavailable" };
  try {
    await clean(db, now);
    return await db.transaction(async (tx) => {
      await lockContacts(tx, ...subjects.map((subject) => subject.contact));
      const limits: LimitResult[] = [];
      for (const { contact } of subjects) {
        const limit = await limitOf(tx, contact, now);
        if (limit) limits.push(limit);
      }
      // The one that takes longer to end
      const tooMany = limits.find((limit) => limit.status === "too_many");
      if (tooMany) return tooMany;
      if (limits.length) {
        const waits = limits.map((limit) => (limit.status === "wait" ? limit.seconds : 0));
        return { status: "wait" as const, seconds: Math.max(...waits) };
      }
      // R108: one request, whatever the number of codes. Last lock, and only if R38 let it through
      if (visit && !(await countVisit(tx, visit, "code", now))) {
        return { status: "visitor_limit" as const };
      }

      const codes: string[] = [];
      for (const subject of subjects) {
        const code = String(randomInt(1_000_000)).padStart(6, "0");
        codes.push(code);
        await tx.insert(verificationCode).values({
          contact: subject.contact,
          codeHash: hashCode(secret, subject, code),
          createdAt: now,
          expiresAt: secondsAfter(now, codeMinutes * 60),
        });
      }
      return { status: "sent" as const, codes };
    });
  } catch (error) {
    throw withoutDetails(error);
  }
}

// Pasted with spaces, as in "482 915". What is not a code is not a guess, and spends no attempt
export function readCode(input: unknown) {
  const code = typeof input === "string" ? input.replace(/\s/g, "") : "";
  return /^\d{6}$/.test(code) ? code : null;
}

// R38 and R93, for one code or for several at once, as in the change of number: each one spends an
// attempt, and they are used only if all of them are right. The contacts must be locked. A wrong
// code is an answer, not an exception: the attempts have to be committed
export async function useCodes(
  tx: Writer,
  secret: string,
  tries: { subject: Subject; code: string }[],
  now: Date,
): Promise<boolean> {
  const checked: { id: string; attempts: number; right: boolean }[] = [];
  for (const { subject, code } of tries) {
    const [last] = await tx
      .select()
      .from(verificationCode)
      .where(eq(verificationCode.contact, subject.contact))
      .orderBy(desc(verificationCode.createdAt))
      .limit(1)
      .for("update");
    if (!last || last.usedAt || last.expiresAt <= now || last.attempts >= maxAttempts) continue;
    const right = timingSafeEqual(
      Buffer.from(last.codeHash, "hex"),
      Buffer.from(hashCode(secret, subject, code), "hex"),
    );
    checked.push({ id: last.id, attempts: last.attempts + 1, right });
  }

  const all = checked.length === tries.length && checked.every((one) => one.right);
  for (const { id, attempts } of checked) {
    await tx
      .update(verificationCode)
      .set({ attempts, ...(all ? { usedAt: now } : {}) })
      .where(eq(verificationCode.id, id));
  }
  return all;
}

type Sent<Contact> = LimitResult | ({ status: "sent"; code: string } & Contact);
export type RequestResult =
  | { status: "invalid"; error: "required" | "invalid" | "not_example" }
  // R45: the code goes back only in this answer, to be shown as the simulated message
  | Sent<{ phone: string }>;
export type EmailRequestResult =
  { status: "invalid"; error: "required" | "invalid" | "not_example" } | Sent<{ email: string }>;

// The same for a wrong, an expired and a used code, and for one without attempts left (R93)
export type VerifyResult = { status: "wrong" } | ({ status: "entered" } & NewAccess);

export async function requestCode(
  db: Database,
  secret: string,
  input: unknown,
  now: Date,
  visit?: Visit,
): Promise<RequestResult> {
  const { phone, error } = parsePhone(input);
  if (error) return { status: "invalid", error }; // R66: before anything is written
  const result = await sendCodes(db, secret, [{ purpose: "enter", contact: phone }], now, visit);
  return result.status === "sent" ? { status: "sent", phone, code: result.codes[0] } : result;
}

export async function requestEmailCode(
  db: Database,
  secret: string,
  input: unknown,
  now: Date,
  visit?: Visit,
): Promise<EmailRequestResult> {
  const { email, error } = parseEmail(input);
  if (error) return { status: "invalid", error }; // R67
  const result = await sendCodes(db, secret, [{ purpose: "enter", contact: email }], now, visit);
  return result.status === "sent" ? { status: "sent", email, code: result.codes[0] } : result;
}

// R97: the phone of an account opens the account. Without one, the future appointments (R40)
export async function verifyCode(
  db: Database,
  secret: string,
  input: { phone: unknown; code: unknown },
  now: Date,
): Promise<VerifyResult> {
  const { phone, error } = parsePhone(input.phone);
  const code = readCode(input.code);
  if (error || !code) return { status: "wrong" };

  try {
    return await db.transaction(async (tx): Promise<VerifyResult> => {
      await lockContacts(tx, phone);
      const subject: Subject = { purpose: "enter", contact: phone };
      if (!(await useCodes(tx, secret, [{ subject, code }], now))) return { status: "wrong" };

      // Nobody creates or deletes the account of this phone meanwhile
      await lockPhones(tx, phone);
      const [account] = await tx
        .select({ id: customerAccount.id })
        .from(customerAccount)
        .where(eq(customerAccount.phone, phone))
        .for("share");
      const access = await startAccess(tx, account ? { accountId: account.id } : { phone }, now);
      return { status: "entered", ...access };
    });
  } catch (error) {
    throw withoutDetails(error);
  }
}

// R47: only a confirmed e-mail. "no_account" is said only to whoever proved the e-mail (R39)
export async function verifyEmailCode(
  db: Database,
  secret: string,
  input: { email: unknown; code: unknown },
  now: Date,
): Promise<VerifyResult | { status: "no_account" }> {
  const { email, error } = parseEmail(input.email);
  const code = readCode(input.code);
  if (error || !code) return { status: "wrong" };

  try {
    return await db.transaction(async (tx): Promise<VerifyResult | { status: "no_account" }> => {
      await lockContacts(tx, email);
      const subject: Subject = { purpose: "enter", contact: email };
      if (!(await useCodes(tx, secret, [{ subject, code }], now))) return { status: "wrong" };

      const [account] = await tx
        .select({ id: customerAccount.id })
        .from(customerAccount)
        .where(
          and(
            eq(sql`lower(${customerAccount.email})`, email),
            isNotNull(customerAccount.emailConfirmedAt),
          ),
        )
        .for("share");
      if (!account) return { status: "no_account" };
      return { status: "entered", ...(await startAccess(tx, { accountId: account.id }, now)) };
    });
  } catch (error) {
    throw withoutDetails(error);
  }
}
