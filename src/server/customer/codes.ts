// The code that a customer receives by WhatsApp, simulated (R32, R36 to R39, R45, R93).
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gt, lt, lte, sql } from "drizzle-orm";
import { parsePhone } from "../booking/customer";
import { newLinkCode as newToken } from "../booking/link-code";
import type { Database, Reader } from "../booking/offer";
import { customerAccess, verificationCode } from "../db/business-schema";
import { withoutDetails } from "../db/errors";
import { accessMinutes, hashToken } from "./access";

export const codeMinutes = 5; // R38
export const secondsBetweenCodes = 60;
export const codesPerHour = 5;
const maxAttempts = 5;

export type RequestResult =
  | { status: "invalid"; error: "required" | "invalid" | "not_example" }
  | { status: "wait"; seconds: number }
  | { status: "too_many" }
  // R45: the code goes back only in this answer, to be shown as the simulated message
  | { status: "sent"; phone: string; code: string };

// The same for a wrong, an expired and a used code, and for one without attempts left (R93)
export type VerifyResult = { status: "wrong" } | { status: "entered"; token: string };

// A key of its own, so that this use of the secret says nothing about the others
const keyOf = (secret: string) => createHmac("sha256", secret).update("customer-code").digest();
const hashCode = (secret: string, contact: string, code: string) =>
  createHmac("sha256", keyOf(secret)).update(`${contact}:${code}`).digest("hex");

// One queue per contact for asking and for checking. There is no row to lock before the first
// code, so the lock is on a number made from the contact
const lockContact = (tx: Reader, contact: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`customer-code:${contact}`}, 0))`);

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

// R39: nothing here looks at the appointments
export async function requestCode(
  db: Database,
  secret: string,
  input: unknown,
  now: Date,
): Promise<RequestResult> {
  const { phone, error } = parsePhone(input);
  if (error) return { status: "invalid", error }; // R66: before anything is written

  try {
    await clean(db, now);
    return await db.transaction(async (tx): Promise<RequestResult> => {
      await lockContact(tx, phone);
      const lastHour = await tx
        .select({ createdAt: verificationCode.createdAt })
        .from(verificationCode)
        .where(
          and(
            eq(verificationCode.contact, phone),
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
      if (lastHour.length >= codesPerHour) return { status: "too_many" };

      const code = String(randomInt(1_000_000)).padStart(6, "0");
      await tx.insert(verificationCode).values({
        contact: phone,
        codeHash: hashCode(secret, phone, code),
        createdAt: now,
        expiresAt: secondsAfter(now, codeMinutes * 60),
      });
      return { status: "sent", phone, code };
    });
  } catch (error) {
    throw withoutDetails(error);
  }
}

// R38 and R93. A wrong code is an answer, not an exception: the attempt has to be committed
export async function verifyCode(
  db: Database,
  secret: string,
  input: { phone: unknown; code: unknown },
  now: Date,
): Promise<VerifyResult> {
  const { phone, error } = parsePhone(input.phone);
  // Pasted with spaces, as in "482 915"
  const code = typeof input.code === "string" ? input.code.replace(/\s/g, "") : "";
  // Not a code: it is not a guess, and spends no attempt
  if (error || !/^\d{6}$/.test(code)) return { status: "wrong" };

  try {
    return await db.transaction(async (tx): Promise<VerifyResult> => {
      await lockContact(tx, phone);
      const [last] = await tx
        .select()
        .from(verificationCode)
        .where(eq(verificationCode.contact, phone))
        .orderBy(desc(verificationCode.createdAt))
        .limit(1)
        .for("update");
      if (!last || last.usedAt || last.expiresAt <= now || last.attempts >= maxAttempts) {
        return { status: "wrong" };
      }

      const right = timingSafeEqual(
        Buffer.from(last.codeHash, "hex"),
        Buffer.from(hashCode(secret, phone, code), "hex"),
      );
      await tx
        .update(verificationCode)
        .set({ attempts: last.attempts + 1, ...(right ? { usedAt: now } : {}) })
        .where(eq(verificationCode.id, last.id));
      if (!right) return { status: "wrong" };

      const token = newToken();
      await tx.insert(customerAccess).values({
        phone,
        tokenHash: hashToken(token),
        createdAt: now,
        expiresAt: secondsAfter(now, accessMinutes * 60),
      });
      return { status: "entered", token };
    });
  } catch (error) {
    throw withoutDetails(error);
  }
}
