// The account of a customer (R36, R38, R41 to R48, R97 to R104)
import { randomUUID } from "node:crypto";
import { inspect } from "node:util";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import type { Viewer } from "@/server/auth/viewer";
import { findAppointment } from "@/server/booking/appointment";
import { cancelByCustomer } from "@/server/booking/cancel";
import { cancelByShop, completeAppointment, recordNoShow } from "@/server/booking/change-status";
import { endAccess, findAccess } from "@/server/customer/access";
import { createAccount, deleteAccount, findProfile, updateName } from "@/server/customer/account";
import {
  cancelWithAccess,
  findCustomerAppointment,
  listCustomerAppointments,
  listHistory,
  type HistoryTab,
} from "@/server/customer/appointments";
import {
  requestCode,
  requestEmailCode,
  verifyCode,
  verifyEmailCode,
} from "@/server/customer/codes";
import {
  changePhone,
  confirmEmail,
  requestEmailChange,
  requestPhoneChange,
} from "@/server/customer/contacts";
import { getPool } from "@/server/db/client";
import {
  accesses,
  accounts,
  after,
  appointments,
  confirm,
  day,
  enter,
  enterByEmail,
  forgetCodes,
  guestBooking,
  newAccount,
  secret,
  sent,
  staffBooking,
  wrongFor,
} from "./account-helpers";
import { db, newBarber, newService, now, sql, wipe } from "./booking-helpers";
import { createUser } from "./helpers";

const mine = "11900001111";
const theirs = "11900002222";
const other = "11900003333";
const email = "pessoa@example.com";

let serviceId = "";
let caio = "";
let renato = "";
let admin: Viewer;
beforeAll(async () => {
  admin = { role: "admin", userId: (await createUser("admin")).id };
});
beforeEach(async () => {
  await wipe();
  serviceId = await newService();
  caio = await newBarber();
  renato = await newBarber("Renato");
});
afterAll(async () => {
  await wipe();
  await getPool().end();
});

// Tuesday, 2027-01-05, unless the test says otherwise
const at = (time: string, barberId = caio, date = "2027-01-05") => ({
  serviceId,
  barberId,
  time,
  date,
});
const idOf = async (phone: string) =>
  (await accounts()).find((row) => row.phone === phone)?.id as string;
const onlyId = async () =>
  (await sql("select id from appointment order by starts_at limit 1")).rows[0].id as string;
const enterAgain = (phone: string, when = now) => enter(phone, when);

type Change = { phone?: string; proof?: "phone" | "email" };
async function askChange(token: string, { phone = theirs, proof = "phone" }: Change = {}) {
  await forgetCodes();
  const result = await requestPhoneChange(db, secret, token, { phone, proof }, now);
  if (result.status !== "sent") throw new Error(result.status);
  return { phone, proof, newCode: result.newCode, proofCode: result.proofCode };
}
const change = async (token: string, options: Change = {}) =>
  changePhone(db, secret, token, await askChange(token, options), now);

describe("R41 and R97: the account", () => {
  test("R36 and R41: only after the code, with the phone that was proved", async () => {
    const input = { firstName: " Ana ", lastName: "Exemplo", email: "ANA@example.com" };
    expect(await createAccount(db, "x".repeat(43), input, now)).toEqual({ status: "no_access" });
    expect(await createAccount(db, undefined, input, now)).toEqual({ status: "no_access" });
    expect(await accounts()).toEqual([]);

    const token = await enter(mine);
    const created = await createAccount(db, token, input, now);
    expect(created).toMatchObject({ status: "created", maxAgeSeconds: 30 * day });
    // The old access gives way to another one
    expect(await findAccess(db, token, now)).toBeNull();
    const next = (created as { token: string }).token;
    expect(next).not.toBe(token);
    expect(await findProfile(db, next, now)).toEqual({
      firstName: "Ana",
      lastName: "Exemplo",
      phone: mine,
      email: "ana@example.com",
      emailConfirmed: false,
    });
    // Sent again with the new access: nothing else is created
    expect(await createAccount(db, next, input, now)).toEqual({ status: "connected" });
    expect(await createAccount(db, token, input, now)).toEqual({ status: "no_access" });
    expect(await accounts()).toHaveLength(1);
  });

  test("R41: refuses data that does not pass, and keeps the access", async () => {
    const token = await enter(mine);
    const result = await createAccount(
      db,
      token,
      { firstName: "", lastName: "a\tb", email: "pessoa@gmail.com" },
      now,
    );
    expect(result).toEqual({
      status: "invalid",
      errors: { firstName: "required", lastName: "control_chars", email: "not_example" },
    });
    expect(await findAccess(db, token, now)).toEqual({ kind: "phone", phone: mine });
  });

  test("R97: a phone with an account enters it, and nothing in it changes", async () => {
    const waiting = await enter(mine); // opened before the account existed
    await newAccount(mine);
    const result = await createAccount(
      db,
      waiting,
      { firstName: "Outra", lastName: "Pessoa", email: "" },
      now,
    );
    expect(result).toMatchObject({ status: "entered" });
    expect((await accounts()).map((row) => row.first_name)).toEqual(["Pessoa"]);

    const again = await enterAgain(mine);
    expect(await findAccess(db, again, now)).toMatchObject({ kind: "account", phone: mine });
    // Another phone has no account
    expect(await findAccess(db, await enter(theirs), now)).toMatchObject({ kind: "phone" });
  });

  test("R97: 30 days from the entrance, not renewed by use", async () => {
    const token = await newAccount(mine);
    const last = after(30 * day - 1);
    expect(await findAccess(db, token, after(15 * day))).toMatchObject({ kind: "account" });
    expect(await findProfile(db, token, last)).not.toBeNull();
    expect(await findAccess(db, token, after(30 * day))).toBeNull();
    expect(await findProfile(db, token, after(30 * day))).toBeNull();
  });

  test("R95: without an account it is still 30 minutes", async () => {
    const token = await enter(mine);
    expect(await findAccess(db, token, after(30 * 60 - 1))).toMatchObject({ kind: "phone" });
    expect(await findAccess(db, token, after(30 * 60))).toBeNull();
  });

  test("R97: leaving ends only that device", async () => {
    const one = await newAccount(mine);
    const two = await enterAgain(mine);
    await endAccess(db, one);
    expect(await findAccess(db, one, now)).toBeNull();
    expect(await findAccess(db, two, now)).toMatchObject({ kind: "account" });
  });

  test("the name changes only for who is connected", async () => {
    const token = await newAccount(mine);
    const name = { firstName: "Ana", lastName: "Souza" };
    expect(await updateName(db, await enter(theirs), name, now)).toEqual({ status: "no_access" });
    expect(await updateName(db, token, { firstName: " ", lastName: "x" }, now)).toEqual({
      status: "invalid",
      errors: { firstName: "required", lastName: undefined },
    });
    expect(await updateName(db, token, name, now)).toEqual({ status: "updated" });
    expect(await findProfile(db, token, now)).toMatchObject(name);
  });
});

describe("R98: what the account receives", () => {
  test("R98: at its creation, only the scheduled ones that have not started", async () => {
    await guestBooking(at("10:00", caio, "2027-01-04"), mine, {}, after(-6 * 3600)); // started
    await guestBooking(at("10:00"), mine);
    await staffBooking(admin, at("11:00"), mine);
    await staffBooking(admin, at("12:00"), mine);
    await staffBooking(admin, at("13:00"), theirs);
    const rows = (await sql("select id, starts_at from appointment order by starts_at")).rows;
    await cancelByShop(db, admin, rows[2].id, "Teste"); // the one at 11:00

    await newAccount(mine);
    const id = await idOf(mine);
    expect((await appointments()).map((row) => row.account)).toEqual([
      null, // started
      id,
      null, // canceled
      id,
      null, // another phone
    ]);
  });

  test("R98: later, every new one of the phone, however it is booked", async () => {
    const token = await newAccount(mine);
    await guestBooking(at("10:00"), mine); // the site, without entering
    await guestBooking(at("11:00"), theirs, { accessToken: token, connected: true });
    await staffBooking(admin, at("12:00"), mine);
    await staffBooking(admin, at("13:00"), theirs);
    const id = await idOf(mine);
    expect((await appointments()).map((row) => [row.phone, row.account])).toEqual([
      [mine, id],
      [mine, id],
      [mine, id],
      [theirs, null],
    ]);
  });
});

async function seed(count: number, date: (n: number) => Date, status = "scheduled") {
  const id = await idOf(mine);
  for (let n = 0; n < count; n++) {
    await sql(
      `insert into appointment (barber_id, service_id, service_name, price_cents, starts_at,
         ends_at, status, cancel_reason, customer_first_name, customer_last_name, customer_phone,
         customer_account_id, cancel_token_hash)
       values ($1, $2, 'Corte', 5000, $3::timestamptz, $3::timestamptz + interval '15 minutes', $4,
         case when $4 = 'canceled_by_shop' then 'Teste' end, 'Pessoa', 'Exemplo', $5, $6,
         encode(sha256(convert_to($7, 'UTF8')), 'hex'))`,
      [caio, serviceId, date(n), status, mine, id, randomUUID()],
    );
  }
}
const days = (n: number) => after(n * day);
async function pages(token: string, tab: HistoryTab, when = now) {
  const found: string[][] = [];
  let cursor: string | null | undefined;
  do {
    const result = await listHistory(db, token, { tab, after: cursor }, when);
    if (result.status !== "found") throw new Error(result.status);
    found.push(result.items.map((item) => `${item.date} ${item.time} ${item.status}`));
    cursor = result.older;
  } while (cursor);
  return found;
}

describe("R42 and R99: the tabs", () => {
  test("R42 and R99: each state in its tab", async () => {
    const token = await newAccount(mine);
    await seed(1, () => days(2)); // to come
    await seed(1, () => days(-1)); // started, without a result
    await seed(1, () => days(-2), "completed");
    await seed(1, () => days(-3), "no_show");
    await seed(1, () => days(3), "canceled_by_customer");
    await seed(1, () => days(-4), "canceled_by_shop");

    expect(await pages(token, "upcoming")).toEqual([["2027-01-06 12:00 scheduled"]]);
    expect(await pages(token, "past")).toEqual([
      ["2027-01-03 12:00 scheduled", "2027-01-02 12:00 completed", "2027-01-01 12:00 no_show"],
    ]);
    expect(await pages(token, "canceled")).toEqual([
      ["2027-01-07 12:00 canceled_by_customer", "2026-12-31 12:00 canceled_by_shop"],
    ]);
  });

  test("R99: the one that starts exactly now is not to come anymore", async () => {
    const token = await newAccount(mine);
    await seed(1, () => now);
    expect(await pages(token, "upcoming")).toEqual([[]]);
    expect((await pages(token, "past"))[0]).toHaveLength(1);
  });

  test("R99: 0, 20, 21 and 45, the nearest first to come and the newest first after", async () => {
    const token = await newAccount(mine);
    expect(await pages(token, "upcoming")).toEqual([[]]);
    await seed(20, (n) => days(n + 1));
    expect((await pages(token, "upcoming")).map((page) => page.length)).toEqual([20]);
    await seed(1, () => days(21));
    expect((await pages(token, "upcoming")).map((page) => page.length)).toEqual([20, 1]);
    await seed(24, (n) => days(n + 22));
    const upcoming = await pages(token, "upcoming");
    expect(upcoming.map((page) => page.length)).toEqual([20, 20, 5]);
    expect(upcoming.flat()).toEqual(upcoming.flat().toSorted());
    expect(new Set(upcoming.flat()).size).toBe(45);

    await seed(45, (n) => days(-n - 1), "completed");
    const past = await pages(token, "past");
    expect(past.map((page) => page.length)).toEqual([20, 20, 5]);
    expect(past.flat()).toEqual(past.flat().toSorted().reverse());
  });

  test("R99: two at the same instant are both shown, also between two pages", async () => {
    const token = await newAccount(mine);
    await seed(19, (n) => days(n + 1));
    await seed(1, () => days(20));
    await sql("update appointment set barber_id = $1 where starts_at = $2", [renato, days(20)]);
    await seed(1, () => days(20));
    const upcoming = await pages(token, "upcoming");
    expect(upcoming.map((page) => page.length)).toEqual([20, 1]);
    const first = await listHistory(db, token, { tab: "upcoming" }, now);
    const second = await listHistory(
      db,
      token,
      { tab: "upcoming", after: first.status === "found" ? first.older : null },
      now,
    );
    const ids = [first, second].flatMap((page) =>
      page.status === "found" ? page.items.map((item) => item.id) : [],
    );
    expect(new Set(ids).size).toBe(21);
  });

  test("R99: a malformed cursor is the first page", async () => {
    const token = await newAccount(mine);
    await seed(21, (n) => days(n + 1));
    const first = await listHistory(db, token, { tab: "upcoming" }, now);
    for (const bad of ["x", "1.2", `9${"9".repeat(40)}.x`, ["a"], 5]) {
      expect(await listHistory(db, token, { tab: "upcoming", after: bad }, now)).toEqual(first);
    }
  });

  test("R96: an account reaches only its own, and only by the account", async () => {
    await guestBooking(at("10:00"), theirs);
    const id = await onlyId();
    const token = await newAccount(mine);
    expect(await findCustomerAppointment(db, token, id, now)).toEqual({ status: "not_found" });
    expect(await cancelWithAccess(db, token, id, now)).toEqual({ status: "not_found" });
    expect(await pages(token, "upcoming")).toEqual([[]]);
    expect(await listCustomerAppointments(db, token, now)).toEqual({ status: "no_access" });
    // Whoever entered without an account has no tabs
    expect(await listHistory(db, await enter(theirs), { tab: "upcoming" }, now)).toEqual({
      status: "no_access",
    });
  });

  test("R6: the account cancels within the deadline", async () => {
    const token = await newAccount(mine);
    await guestBooking(at("10:00"), mine);
    const id = await onlyId();
    expect(await findCustomerAppointment(db, token, id, now)).toMatchObject({ status: "found" });
    expect(await cancelWithAccess(db, token, id, now)).toMatchObject({ status: "canceled" });
    expect(await pages(token, "canceled")).toEqual([["2027-01-05 10:00 canceled_by_customer"]]);
  });
});

describe("R100: booking while connected", () => {
  test("R100: the phone is the one of the account; the name changes only there", async () => {
    const token = await newAccount(mine);
    const result = await guestBooking(at("10:00"), theirs, {
      accessToken: token,
      connected: true,
      customer: { firstName: "Outro", lastName: "Nome", phone: theirs, email: "" },
    });
    expect(result.status).toBe("booked");
    expect(await appointments()).toMatchObject([{ phone: mine, firstName: "Outro" }]);
    expect(await findProfile(db, token, now)).toMatchObject({ firstName: "Pessoa" });
  });

  test("R100: with the access ended, nothing is booked", async () => {
    const token = await newAccount(mine);
    await endAccess(db, token);
    const answer = await guestBooking(at("10:00"), mine, { accessToken: token, connected: true });
    expect(answer).toEqual({ status: "disconnected" });
    expect(await appointments()).toEqual([]);
    // A form shown to someone who was not connected books as always
    const guest = await guestBooking(at("10:00"), mine, { accessToken: token });
    expect(guest.status).toBe("booked");
  });

  test("R28 and R64: the limit and the repeated submission are the same", async () => {
    const token = await newAccount(mine);
    const connected = { accessToken: token, connected: true };
    const code = "A".repeat(43);
    const first = await guestBooking(at("10:00"), theirs, { ...connected, code });
    expect(await guestBooking(at("10:00"), theirs, { ...connected, code })).toEqual(first);
    expect((await guestBooking(at("11:00"), mine, connected)).status).toBe("booked");
    expect((await guestBooking(at("12:00"), mine, connected)).status).toBe("too_many");
    expect(await appointments()).toHaveLength(2);
  });
});

describe("R48 and R101: changing the phone", () => {
  test("R48: needs both codes; one wrong spends an attempt of both and uses neither", async () => {
    const token = await newAccount(mine);
    const codes = await askChange(token);
    const try_ = (newCode: string, proofCode: string) =>
      changePhone(db, secret, token, { ...codes, newCode, proofCode }, now);
    expect(await try_(codes.newCode, wrongFor(codes.proofCode))).toEqual({ status: "wrong" });
    expect(await try_(wrongFor(codes.newCode), codes.proofCode)).toEqual({ status: "wrong" });
    if (codes.newCode !== codes.proofCode) {
      expect(await try_(codes.proofCode, codes.newCode)).toEqual({ status: "wrong" });
    }
    const rows = (await sql("select attempts, used_at from verification_code")).rows;
    expect(rows.every((row) => row.used_at === null && row.attempts >= 2)).toBe(true);
    expect((await accounts())[0].phone).toBe(mine);

    expect(await try_(codes.newCode, codes.proofCode)).toEqual({ status: "changed" });
    expect((await accounts())[0].phone).toBe(theirs);
    // Used: the same two do not work again, and the number is already this one
    expect(await try_(codes.newCode, codes.proofCode)).toEqual({ status: "same" });
    expect(await change(token, { phone: mine })).toEqual({ status: "changed" });
  });

  test("R48: expired, exhausted and missing codes are wrong", async () => {
    const token = await newAccount(mine);
    let codes = await askChange(token);
    expect(await changePhone(db, secret, token, codes, after(300))).toEqual({ status: "wrong" });
    codes = await askChange(token);
    for (let n = 0; n < 5; n++) {
      await changePhone(db, secret, token, { ...codes, newCode: wrongFor(codes.newCode) }, now);
    }
    expect(await changePhone(db, secret, token, codes, now)).toEqual({ status: "wrong" });
    await forgetCodes();
    expect(await changePhone(db, secret, token, codes, now)).toEqual({ status: "wrong" });
    expect((await accounts())[0].phone).toBe(mine);
  });

  test("R48: the second code may go to the confirmed e-mail, never to another", async () => {
    const token = await newAccount(mine, now, email);
    const ask = (proof: unknown) =>
      requestPhoneChange(db, secret, token, { phone: theirs, proof }, now);
    await forgetCodes();
    expect(await ask("email")).toEqual({ status: "no_email" });
    expect(await ask("other")).toEqual({ status: "no_email" });
    expect(await confirm(token, email)).toEqual({ status: "confirmed" });
    await forgetCodes();
    expect(await ask("email")).toMatchObject({ status: "sent", contact: email });
    expect(await change(token, { proof: "email" })).toEqual({ status: "changed" });
  });

  test("R101: a number with an account is refused, only after the codes; so is the same", async () => {
    const token = await newAccount(mine);
    await newAccount(theirs);
    await forgetCodes();
    const asked = await requestPhoneChange(
      db,
      secret,
      token,
      { phone: theirs, proof: "phone" },
      now,
    );
    expect(asked.status).toBe("sent"); // R39: the request says nothing
    expect(await change(token)).toEqual({ status: "taken" });
    expect(await change(token, { phone: other })).toEqual({ status: "changed" });
    expect(
      await requestPhoneChange(db, secret, token, { phone: other, proof: "phone" }, now),
    ).toEqual({ status: "same" });
  });

  test("R46: the same account, with its history and date of creation", async () => {
    const token = await newAccount(mine);
    await seed(1, () => days(-1), "completed");
    const [before] = await accounts();
    await change(token);
    await confirm(token, email);
    const [afterwards] = await accounts();
    expect(afterwards).toEqual({
      ...before,
      phone: theirs,
      email,
      email_confirmed_at: now,
    });
    expect((await pages(token, "past"))[0]).toHaveLength(1);
  });

  test("R101: the future ones move, the old number loses them, the link stays", async () => {
    const token = await newAccount(mine);
    const oldAccess = await enterAgain(mine);
    const code = "B".repeat(43);
    await guestBooking(at("10:00"), mine, { code });
    await seed(1, () => days(-1), "completed");
    await staffBooking(admin, at("11:00"), theirs); // of the new number
    await staffBooking(admin, at("12:00"), other);

    expect(await change(token)).toEqual({ status: "changed" });
    const id = await idOf(theirs);
    expect((await appointments()).map((row) => [row.phone, row.account])).toEqual([
      [mine, id], // the past one stays as it was booked
      [theirs, id],
      [theirs, id],
      [other, null],
    ]);
    // The other devices are out; this one stays
    expect(await findAccess(db, oldAccess, now)).toBeNull();
    expect(await findAccess(db, token, now)).toMatchObject({ kind: "account", phone: theirs });

    const old = await enter(mine);
    expect(await listCustomerAppointments(db, old, now)).toEqual({
      status: "found",
      appointments: [],
    });
    const moved = (await sql("select id from appointment where cancel_token_hash <> ''")).rows;
    for (const row of moved) {
      expect(await cancelWithAccess(db, old, row.id, now)).toEqual({ status: "not_found" });
    }
    expect(await findAppointment(db, code)).toMatchObject({ status: "scheduled" });
    expect(await cancelByCustomer(db, code, now)).toMatchObject({ status: "canceled" });
  });

  test("R101: going over the limit of R28 cancels nothing", async () => {
    const token = await newAccount(mine);
    await guestBooking(at("10:00"), mine);
    await guestBooking(at("11:00"), mine);
    await guestBooking(at("12:00"), theirs);
    await change(token);
    expect((await appointments()).map((row) => row.status)).toEqual([
      "scheduled",
      "scheduled",
      "scheduled",
    ]);
  });
});

describe("R47 and R102: the e-mail", () => {
  test("R47: enters only by a confirmed e-mail, and creates nothing", async () => {
    const token = await newAccount(mine, now, email);
    expect(await enterByEmail(email)).toEqual({ status: "no_account" });
    expect(await enterByEmail("ninguem@example.com")).toEqual({ status: "no_account" });
    expect(await accounts()).toHaveLength(1);
    expect(await confirm(token, email)).toEqual({ status: "confirmed" });
    const entered = await enterByEmail("PESSOA@example.com");
    expect(entered).toMatchObject({ status: "entered", maxAgeSeconds: 30 * day });
  });

  test("R39 and R47: asking answers the same with and without an account", async () => {
    await confirm(await newAccount(mine), email);
    const ask = async (address: string) => {
      await forgetCodes();
      const result = await requestEmailCode(db, secret, address, now);
      return { ...result, code: "", email: "" };
    };
    expect(await ask(email)).toEqual(await ask("ninguem@example.com"));
    expect(await requestEmailCode(db, secret, "a@gmail.com", now)).toEqual({
      status: "invalid",
      error: "not_example",
    });
    expect(await requestEmailCode(db, secret, "", now)).toEqual({
      status: "invalid",
      error: "required",
    });
  });

  test("R102: an unconfirmed e-mail reserves nothing; the second to confirm is refused", async () => {
    const one = await newAccount(mine, now, email);
    const two = await newAccount(theirs, now, email);
    expect(await confirm(two, "PESSOA@example.com")).toEqual({ status: "confirmed" });
    expect(await confirm(one, email)).toEqual({ status: "taken" });
    expect((await findProfile(db, one, now))?.emailConfirmed).toBe(false);
    // The database refuses it too
    await expect(
      sql("update customer_account set email_confirmed_at = now() where phone = $1", [mine]),
    ).rejects.toMatchObject({ constraint: "customer_account_confirmed_email_unique" });
    await expect(
      sql("update customer_account set email = null where phone = $1", [theirs]),
    ).rejects.toMatchObject({ constraint: "customer_account_confirmed_check" });
  });

  test("R102: the address changes only when the new one is confirmed", async () => {
    const token = await newAccount(mine);
    await confirm(token, email);
    await forgetCodes();
    const asked = await requestEmailChange(db, secret, token, "nova@example.com", now);
    if (asked.status !== "sent") throw new Error(asked.status);
    const input = { email: "nova@example.com", code: wrongFor(asked.code) };
    expect(await confirmEmail(db, secret, token, input, now)).toEqual({ status: "wrong" });
    expect((await findProfile(db, token, now))?.email).toBe(email);
    expect(await confirmEmail(db, secret, token, { ...input, code: asked.code }, now)).toEqual({
      status: "confirmed",
    });
    expect(await findProfile(db, token, now)).toMatchObject({
      email: "nova@example.com",
      emailConfirmed: true,
    });
    expect(await enterByEmail(email)).toEqual({ status: "no_account" });
  });
});

describe("R104: one code, one purpose, one account", () => {
  test("R104: a code to confirm an e-mail does not open the account, and the reverse", async () => {
    const a = await newAccount(mine, now, email);
    await confirm(a, email);
    await forgetCodes();
    const toConfirm = await requestEmailChange(db, secret, a, email, now);
    if (toConfirm.status !== "sent") throw new Error(toConfirm.status);
    const input = { email, code: toConfirm.code };
    expect(await verifyEmailCode(db, secret, input, now)).toEqual({ status: "wrong" });
    expect(await confirmEmail(db, secret, a, input, now)).toEqual({ status: "confirmed" });

    await forgetCodes();
    const toEnter = await requestEmailCode(db, secret, email, now);
    if (toEnter.status !== "sent") throw new Error(toEnter.status);
    expect(await confirmEmail(db, secret, a, { email, code: toEnter.code }, now)).toEqual({
      status: "wrong",
    });
    expect(await verifyEmailCode(db, secret, { email, code: toEnter.code }, now)).toMatchObject({
      status: "entered",
    });
  });

  test("R104: the code of one account does not work in another", async () => {
    const a = await newAccount(mine);
    const b = await newAccount(theirs);
    const address = "nova@example.com";
    await forgetCodes();
    const asked = await requestEmailChange(db, secret, a, address, now);
    if (asked.status !== "sent") throw new Error(asked.status);
    const input = { email: address, code: asked.code };
    expect(await confirmEmail(db, secret, b, input, now)).toEqual({ status: "wrong" });
    expect(await confirmEmail(db, secret, a, input, now)).toEqual({ status: "confirmed" });
  });

  test("R104: the codes of a change of number enter nowhere, nor the one of entering changes", async () => {
    const token = await newAccount(mine);
    const codes = await askChange(token);
    expect(await verifyCode(db, secret, { phone: theirs, code: codes.newCode }, now)).toEqual({
      status: "wrong",
    });
    expect(await verifyCode(db, secret, { phone: mine, code: codes.proofCode }, now)).toEqual({
      status: "wrong",
    });
    const entering = await sent(mine); // forgets the others
    await requestCode(db, secret, theirs, now);
    expect(
      await changePhone(
        db,
        secret,
        token,
        { phone: theirs, proof: "phone", newCode: entering, proofCode: entering },
        now,
      ),
    ).toEqual({ status: "wrong" });
  });

  test("R38 and R104: the limits count every code of the contact", async () => {
    const token = await newAccount(mine, now, email);
    await confirm(token, email);
    await forgetCodes();
    const minute = (n: number) => after(n * 60);
    const results = [
      await requestEmailCode(db, secret, email, minute(0)),
      await requestEmailChange(db, secret, token, email, minute(1)),
      await requestPhoneChange(db, secret, token, { phone: theirs, proof: "email" }, minute(2)),
      await requestEmailCode(db, secret, email, minute(3)),
      await requestEmailChange(db, secret, token, email, minute(4)),
    ];
    expect(results.map((result) => result.status)).toEqual(Array(5).fill("sent"));
    for (const sixth of [
      () => requestEmailCode(db, secret, email, minute(5)),
      () => requestEmailChange(db, secret, token, email, minute(5)),
      () => requestPhoneChange(db, secret, token, { phone: other, proof: "email" }, minute(5)),
    ]) {
      expect(await sixth()).toEqual({ status: "too_many" });
    }
    // None of the two codes is sent when one of the contacts is at the limit
    const { rows } = await sql("select 1 from verification_code where contact = $1", [other]);
    expect(rows).toEqual([]);
  });
});

describe("R43 and R103: deleting the account", () => {
  test("R43 and R103: the data and every device go, the appointments stay", async () => {
    const token = await newAccount(mine, now, email);
    const second = await enterAgain(mine);
    const stranger = await newAccount(theirs);
    const code = "C".repeat(43);
    await guestBooking(at("10:00"), mine, { code });
    await seed(1, () => days(-1), "completed");
    const before = await appointments();

    expect(await deleteAccount(db, await enter(other), now)).toEqual({ status: "no_access" });
    expect(await deleteAccount(db, token, now)).toEqual({ status: "deleted" });
    expect(await deleteAccount(db, token, now)).toEqual({ status: "no_access" });

    expect((await accounts()).map((row) => row.phone)).toEqual([theirs]);
    expect(await findAccess(db, second, now)).toBeNull();
    expect(await findAccess(db, stranger, now)).not.toBeNull();
    expect(await appointments()).toEqual(before.map((row) => ({ ...row, account: null })));
    expect(await findAppointment(db, code)).toMatchObject({ status: "scheduled" });
    const byPhone = await listCustomerAppointments(db, await enter(mine), now);
    expect(byPhone).toMatchObject({ status: "found", appointments: [{ time: "10:00" }] });

    // A new account does not bring the history back; the future one joins it (R98)
    const next = await newAccount(mine);
    expect(await pages(next, "past")).toEqual([[]]);
    expect((await pages(next, "upcoming"))[0]).toHaveLength(1);
  });
});

describe("R44: the account is not a user", () => {
  test("R44: an account with the e-mail of the staff gains nothing", async () => {
    const staff = await createUser("admin");
    const users = async () => (await sql('select count(*)::int as n from "user"')).rows[0].n;
    const sessions = async () => (await sql('select count(*)::int as n from "session"')).rows[0].n;
    const before = await users();
    const opened = await sessions();
    await sql("update \"user\" set email = 'chefe@example.com' where id = $1", [staff.id]);
    const token = await newAccount(mine);
    expect(await confirm(token, "chefe@example.com")).toEqual({ status: "confirmed" });
    expect(await users()).toBe(before);
    const entered = await enterByEmail("chefe@example.com");
    expect(entered).toMatchObject({ status: "entered" });
    expect(await sessions()).toBe(opened);
  });
});

// A trigger of the database makes the last write of each operation fail
async function failing(table: string, operation: string, run: () => Promise<unknown>) {
  await sql(`create or replace function fail_now() returns trigger language plpgsql as
    $$ begin raise exception 'forced %', coalesce(new::text, old::text); end $$`);
  await sql(
    `create trigger fail_now before ${operation} on ${table} for each row execute function fail_now()`,
  );
  try {
    return await run().then(
      () => null,
      (error: unknown) => error,
    );
  } finally {
    await sql(`drop trigger fail_now on ${table}`);
    await sql("drop function fail_now");
  }
}
const everything = async () =>
  JSON.stringify([await accounts(), await appointments(), await accesses()]);

describe("all or nothing, and nothing personal in errors", () => {
  const personal = [mine, theirs, email, "Pessoa"];

  test("a failure in the middle of creating, changing or deleting undoes it all", async () => {
    const spies = (["log", "warn", "error"] as const).map((level) => vi.spyOn(console, level));
    await guestBooking(at("10:00"), mine);
    const waiting = await enter(mine);
    const state = [await everything()];
    const input = { firstName: "Pessoa", lastName: "Exemplo", email };
    const errors = [
      await failing("customer_access", "insert", () => createAccount(db, waiting, input, now)),
    ];
    expect(await everything()).toBe(state[0]);

    const token = await newAccount(mine, now, email);
    await enterAgain(mine);
    const codes = await askChange(token);
    state.push(await everything());
    errors.push(
      await failing("customer_access", "delete", () => changePhone(db, secret, token, codes, now)),
    );
    expect(await everything()).toBe(state[1]);
    errors.push(await failing("customer_account", "delete", () => deleteAccount(db, token, now)));
    expect(await everything()).toBe(state[1]);

    const printed = inspect([errors, spies.map((spy) => spy.mock.calls)], { depth: 10 });
    expect(errors.every((error) => error instanceof Error)).toBe(true);
    for (const value of [...personal, token, codes.newCode, codes.proofCode]) {
      expect(printed.includes(value), "a secret in an error or in the log").toBe(false);
    }
    spies.forEach((spy) => spy.mockRestore());
  });

  test("the database never holds a token or a code", async () => {
    const token = await newAccount(mine);
    const codes = await askChange(token);
    const stored = JSON.stringify(
      (await sql("select * from customer_access, verification_code, customer_account")).rows,
    );
    for (const value of [token, codes.newCode, codes.proofCode]) {
      expect(stored.includes(`"${value}"`)).toBe(false);
    }
  });

  test("R66 and R82: the staff is not limited, and the phone stays of the example range", async () => {
    await newAccount(mine);
    for (const time of ["10:00", "11:00", "12:00"]) await staffBooking(admin, at(time), mine);
    expect(await appointments()).toHaveLength(3);
    expect(await verifyCode(db, secret, { phone: "11988887777", code: "000000" }, now)).toEqual({
      status: "wrong",
    });
    const real = await requestCode(db, secret, "11988887777", now);
    expect(real).toEqual({ status: "invalid", error: "not_example" });
  });

  test("R73: a result of the staff stays in the history of the account", async () => {
    const token = await newAccount(mine);
    await guestBooking(at("10:00"), mine);
    await guestBooking(at("11:00"), mine);
    const ids = (await sql("select id from appointment order by starts_at")).rows;
    const later = after(2 * day);
    await completeAppointment(db, admin, ids[0].id, later);
    await recordNoShow(db, admin, ids[1].id, later);
    const result = await listHistory(db, token, { tab: "past" }, later);
    expect(result).toMatchObject({ items: [{ status: "no_show" }, { status: "completed" }] });
  });
});

describe("R97 and R104: nothing from the browser chooses the account", () => {
  test("R97: an account id sent along is ignored", async () => {
    const a = await newAccount(mine);
    await newAccount(theirs);
    await staffBooking(admin, at("10:00"), theirs);
    const accountId = await idOf(theirs);
    const sent_ = { accountId, customerAccountId: accountId, id: accountId };

    await updateName(db, a, { ...sent_, firstName: "Ana", lastName: "Souza" }, now);
    expect((await accounts()).map((row) => row.first_name)).toEqual(["Ana", "Pessoa"]);
    expect(await listHistory(db, a, { ...sent_, tab: "upcoming" }, now)).toMatchObject({
      items: [],
    });
    await guestBooking(at("11:00"), mine, { ...sent_, accessToken: a, connected: true });
    expect((await appointments())[1]).toMatchObject({ account: await idOf(mine) });
    expect(await deleteAccount(db, a, now)).toEqual({ status: "deleted" });
    expect((await accounts()).map((row) => row.phone)).toEqual([theirs]);
  });

  test("R104: confirming an e-mail and proving a change of number are two purposes", async () => {
    const token = await newAccount(mine);
    await confirm(token, email);
    // The same account and the same contact: only the purpose tells the two codes apart
    const codes = await askChange(token, { proof: "email" });
    expect(await confirmEmail(db, secret, token, { email, code: codes.proofCode }, now)).toEqual({
      status: "wrong",
    });
    await forgetCodes();
    const asked = await requestEmailChange(db, secret, token, email, now);
    if (asked.status !== "sent") throw new Error(asked.status);
    await requestCode(db, secret, theirs, now);
    const input = { phone: theirs, proof: "email", newCode: "000000", proofCode: asked.code };
    expect(await changePhone(db, secret, token, input, now)).toEqual({ status: "wrong" });
  });
});

// Another connection holds the lock of the phone, as a booking in the middle of its transaction
async function heldPhone(phone: string, run: () => Promise<unknown>) {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `booking-phone:${phone}`,
    ]);
    let done = false;
    const running = run().then(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve, 300));
    const waited = !done;
    await client.query("commit");
    await running;
    return waited;
  } finally {
    client.release();
  }
}

describe("R98: the account and the bookings of a phone wait for each other", () => {
  const input = { firstName: "Pessoa", lastName: "Exemplo", email: "" };

  test("R98: creating waits for who holds the phone", async () => {
    const waiting = await enter(mine);
    expect(await heldPhone(mine, () => createAccount(db, waiting, input, now))).toBe(true);
    // Another phone does not wait
    const another = await enter(theirs);
    expect(await heldPhone(mine, () => createAccount(db, another, input, now))).toBe(false);
  });

  test("R98: booking by the staff, changing and deleting wait too", async () => {
    const token = await newAccount(mine);
    expect(await heldPhone(mine, () => staffBooking(admin, at("10:00"), mine))).toBe(true);
    const codes = await askChange(token);
    expect(await heldPhone(theirs, () => changePhone(db, secret, token, codes, now))).toBe(true);
    expect(await heldPhone(theirs, () => deleteAccount(db, token, now))).toBe(true);
  });
});
