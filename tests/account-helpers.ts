// What the tests of the account share: entering, creating an account and booking in each way
import { book } from "@/server/booking/book";
import { bookByStaff } from "@/server/booking/staff-booking";
import type { Viewer } from "@/server/auth/viewer";
import { createAccount } from "@/server/customer/account";
import { confirmEmail, requestEmailChange } from "@/server/customer/contacts";
import {
  requestCode,
  requestEmailCode,
  verifyCode,
  verifyEmailCode,
} from "@/server/customer/codes";
import { db, now, request, sql } from "./booking-helpers";

// R105: codes are only asked for with the demo on. It holds for the file that imports this
process.env.DEMO_MODE = "on";

export const secret = "test-only-secret-with-more-than-32-characters";
export const after = (seconds: number, from = now) => new Date(from.getTime() + seconds * 1000);
export const day = 24 * 60 * 60;
export const wrongFor = (code: string) => (code === "000000" ? "000001" : "000000");

// For the tests that are not about the limits of R38
export const forgetCodes = () => sql("delete from verification_code");

export async function sent(phone: string, at = now) {
  await forgetCodes();
  const result = await requestCode(db, secret, phone, at);
  if (result.status !== "sent") throw new Error(result.status);
  return result.code;
}

export async function enter(phone: string, at = now) {
  const result = await verifyCode(db, secret, { phone, code: await sent(phone, at) }, at);
  if (result.status !== "entered") throw new Error(result.status);
  return result.token;
}

export async function newAccount(phone: string, at = now, email = "") {
  const result = await createAccount(
    db,
    await enter(phone, at),
    { firstName: "Pessoa", lastName: "Exemplo", email },
    at,
  );
  if (result.status !== "created") throw new Error(result.status);
  return result.token;
}

export async function confirm(token: string, email: string, at = now) {
  await forgetCodes();
  const asked = await requestEmailChange(db, secret, token, email, at);
  if (asked.status !== "sent") throw new Error(asked.status);
  return confirmEmail(db, secret, token, { email, code: asked.code }, at);
}

export async function enterByEmail(email: string, at = now) {
  await forgetCodes();
  const asked = await requestEmailCode(db, secret, email, at);
  if (asked.status !== "sent") throw new Error(asked.status);
  return verifyEmailCode(db, secret, { email, code: asked.code }, at);
}

type Where = { serviceId: string; barberId: string; time: string; date?: string };

export const guestBooking = (where: Where, phone: string, extra = {}, at = now) =>
  book(db, { ...request({ ...where, customer: { phone } }), ...extra }, at);

export const staffBooking = (admin: Viewer, where: Where, phone: string, at = now) =>
  bookByStaff(db, admin, request({ ...where, customer: { phone } }), at);

export const appointments = async () =>
  (
    await sql(
      `select customer_phone as phone, customer_account_id as account, status,
         customer_first_name as "firstName", starts_at as "startsAt"
       from appointment order by starts_at, barber_id`,
    )
  ).rows as {
    phone: string;
    account: string | null;
    status: string;
    firstName: string;
    startsAt: Date;
  }[];

export const accounts = async () =>
  (await sql("select * from customer_account order by phone")).rows;
export const accesses = async () =>
  (await sql("select phone, account_id from customer_access order by created_at, id")).rows;
