import { inspect } from "node:util";
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { onRequestError } from "@/instrumentation";
import { findAppointment } from "@/server/booking/appointment";
import { book, type BookingInput } from "@/server/booking/book";
import { addDays } from "@/server/booking/calendar";
import { hashLinkCode, newLinkCode } from "@/server/booking/link-code";
import { findChosenTime, findFreeTimes } from "@/server/booking/offer";
import { setServiceActive, updateService } from "@/server/catalog/services";
import { getPool } from "@/server/db/client";
import { setBarberActive, updateBarber } from "@/server/staff/barbers";
import {
  counts,
  db,
  everyDay,
  newBarber,
  newService,
  now,
  phone,
  racePool,
  request,
  setStatus,
  sql,
  wipe,
  wipeAppointments,
} from "./booking-helpers";

let serviceId = "";
let barberId = "";
beforeEach(async () => {
  await wipe();
  serviceId = await newService();
  barberId = await newBarber();
});
afterAll(async () => {
  await wipe();
  await getPool().end();
});

type Overrides = Partial<Parameters<typeof request>[0]>;
const ask = (overrides: Overrides = {}) => request({ serviceId, barberId, ...overrides });
const statusOf = async (input: BookingInput, at = now) => (await book(db, input, at)).status;
const nothing = { appointments: 0, events: 0, notices: 0 };

async function booked(overrides: Overrides = {}) {
  const input = ask(overrides);
  const result = await book(db, input, now);
  if (result.status !== "booked") throw new Error(result.status);
  return { input, appointment: result.appointment };
}

// Straight to the table, without the rules
const insert = (from: string, to: string, { barber = barberId, status = "scheduled" } = {}) =>
  sql(
    `insert into appointment (barber_id, service_id, service_name, price_cents, starts_at, ends_at,
       status, customer_first_name, customer_last_name, customer_phone, cancel_token_hash,
       cancel_reason)
     values ($1, $2, 'Corte', 5000, $3, $4, $5, 'Pessoa', 'Exemplo', '11900000000', $6,
       case when $5 = 'canceled_by_shop' then 'Motivo de teste' end)`,
    [barber, serviceId, from, to, status, hashLinkCode(newLinkCode())],
  );

test("R3: a customer without an account books, with the event and the simulated notices", async () => {
  const { appointment } = await booked({ customer: { email: "pessoa@example.com" } });
  expect(appointment).toEqual({
    status: "scheduled",
    serviceName: "Corte",
    priceCents: 5000,
    durationMinutes: 60,
    barberName: "Caio",
    startsAt: new Date("2027-01-05T13:00:00Z"),
    date: "2027-01-05",
    time: "10:00",
    channels: ["whatsapp", "email"],
  });
  const events = await sql("select from_status, to_status, actor, user_id from appointment_event");
  expect(events.rows).toEqual([
    { from_status: null, to_status: "scheduled", actor: "customer", user_id: null },
  ]);
  const notices = await sql("select channel, kind, status from notification order by channel");
  expect(notices.rows).toEqual([
    { channel: "email", kind: "booked", status: "simulated" },
    { channel: "whatsapp", kind: "booked", status: "simulated" },
  ]);
});

test("R13 and R14: without an e-mail, only the WhatsApp notice", async () => {
  expect((await booked()).appointment.channels).toEqual(["whatsapp"]);
  expect(await counts()).toEqual({ appointments: 1, events: 1, notices: 1 });
  expect((await sql("select customer_email from appointment")).rows[0].customer_email).toBeNull();
});

test("R4: data that the server refuses write nothing", async () => {
  const input = ask({ customer: { firstName: "", phone: "11988887777" } });
  expect(await book(db, input, now)).toEqual({
    status: "invalid",
    errors: { firstName: "required", phone: "not_example" },
  });
  expect(await counts()).toEqual(nothing);
});

describe("R5: one barber, one customer at a time", () => {
  test("R5: 20 simultaneous requests for equal and overlapping times, 10 rounds", async () => {
    const race = await racePool(20);
    try {
      const times = ["10:00", "10:15", "10:30", "10:45"]; // 60 minutes: they all overlap
      for (let round = 0; round < 10; round++) {
        await wipeAppointments();
        const results = await Promise.all(
          Array.from({ length: 20 }, (_, n) =>
            book(race.db, ask({ time: times[n % 4], customer: { phone: phone(n) } }), now),
          ),
        );
        const statuses = results.map((result) => result.status).sort();
        expect(statuses).toEqual(["booked", ...Array(19).fill("time_taken")]);
        expect(await counts()).toEqual({ appointments: 1, events: 1, notices: 1 });
      }
    } finally {
      await race.end();
    }
  });

  test("R5: touching passes, partly overlapping does not, another barber passes", async () => {
    await booked({ time: "10:00", customer: { phone: phone(1) } });
    const at = (time: string, n: number, barber = barberId) =>
      statusOf(ask({ time, barberId: barber, customer: { phone: phone(n) } }));
    expect(await at("09:15", 2)).toBe("time_taken");
    expect(await at("10:00", 2)).toBe("time_taken");
    expect(await at("10:45", 2)).toBe("time_taken");
    expect(await at("09:00", 2)).toBe("booked");
    expect(await at("11:00", 3)).toBe("booked");
    expect(await at("10:00", 4, await newBarber("Téo"))).toBe("booked");
  });

  test("R5: both kinds of cancellation free the time; the other states do not", async () => {
    for (const status of ["canceled_by_customer", "canceled_by_shop"]) {
      await wipeAppointments();
      await booked();
      await setStatus(status);
      expect(await statusOf(ask()), status).toBe("booked");
    }
    for (const status of ["completed", "no_show"]) {
      await wipeAppointments();
      await booked();
      await setStatus(status);
      expect(await statusOf(ask()), status).toBe("time_taken");
    }
  });

  test("R5: the database refuses by itself, without the server", async () => {
    await insert("2027-01-05T13:00:00Z", "2027-01-05T14:00:00Z");
    const refusal = { code: "23P01", constraint: "appointment_barber_overlap" };
    for (const [from, to] of [
      ["13:00", "14:00"],
      ["13:45", "14:15"],
      ["12:45", "13:15"],
      ["13:15", "13:30"],
      ["12:00", "15:00"],
    ]) {
      await expect(
        insert(`2027-01-05T${from}:00Z`, `2027-01-05T${to}:00Z`),
        from,
      ).rejects.toMatchObject(refusal);
    }
    await insert("2027-01-05T12:00:00Z", "2027-01-05T13:00:00Z");
    await insert("2027-01-05T14:00:00Z", "2027-01-05T15:00:00Z");
    const teo = await newBarber("Téo");
    await insert("2027-01-05T13:00:00Z", "2027-01-05T14:00:00Z", { barber: teo });
    await insert("2027-01-05T13:00:00Z", "2027-01-05T14:00:00Z", { status: "canceled_by_shop" });
    // a canceled one cannot come back over another
    await expect(
      sql(
        `update appointment set status = 'scheduled', cancel_reason = null
         where status = 'canceled_by_shop'`,
      ),
    ).rejects.toMatchObject(refusal);
  });

  test("R5: a refusal of the constraint is 'taken', not an exception", async () => {
    // Someone who does not lock the barber (the lock of a transaction in SQL, for example) holds
    // the time without having committed: the checks see it free, and the constraint decides
    const other = await getPool().connect();
    try {
      await other.query("begin");
      await other.query("set local session_replication_role = replica"); // no lock from the keys
      await other.query(
        `insert into appointment (barber_id, service_id, service_name, price_cents, starts_at,
           ends_at, customer_first_name, customer_last_name, customer_phone, cancel_token_hash)
         values ($1, $2, 'Corte', 0, '2027-01-05T13:00Z', '2027-01-05T14:00Z', 'P', 'E',
           '11900009999', $3)`,
        [barberId, serviceId, hashLinkCode(newLinkCode())],
      );
      const waiting = statusOf(ask());
      await new Promise((resolve) => setTimeout(resolve, 300));
      await other.query("commit");
      expect(await waiting).toBe("time_taken");
    } finally {
      other.release();
    }
  });
});

describe("the database protects the row (SQL direct)", () => {
  const start = "2027-01-05T13:00:00Z";
  test("R50 and R56: up to 8 hours, in quarters", async () => {
    await insert(start, "2027-01-05T21:00:00Z");
    await wipeAppointments();
    for (const end of ["2027-01-05T21:15:00Z", "2027-01-05T13:20:00Z", "infinity"]) {
      await expect(insert(start, end), end).rejects.toMatchObject({
        code: "23514",
        constraint: "appointment_duration_check",
      });
    }
  });

  test("R24: the start is on a quarter hour, and before the end", async () => {
    await expect(insert("2027-01-05T13:10:00Z", "2027-01-05T14:00:00Z")).rejects.toMatchObject({
      constraint: "appointment_quarter_hour_check",
    });
    for (const end of [start, "2027-01-05T12:00:00Z"]) {
      await expect(insert(start, end)).rejects.toMatchObject({ code: "23514" });
    }
  });

  test("price, names, phone, state and the hash", async () => {
    await insert(start, "2027-01-05T14:00:00Z");
    for (const [column, value, constraint] of [
      ["price_cents", -1, "appointment_price_check"],
      ["customer_first_name", "", "appointment_first_name_check"],
      ["customer_last_name", " x", "appointment_last_name_check"],
      ["customer_phone", "(11) 90000-0000", "appointment_phone_check"],
      ["customer_email", "", "appointment_email_check"],
      ["status", "other", "appointment_status_check"],
      ["cancel_token_hash", newLinkCode(), "appointment_token_hash_check"],
    ] as const) {
      await expect(
        sql(`update appointment set ${column} = $1`, [value]),
        column,
      ).rejects.toMatchObject({ code: "23514", constraint });
    }
  });
});

describe("R28 and R65: at most 2 future appointments per phone", () => {
  test("R28: 6 simultaneous requests with different barbers create exactly 2", async () => {
    const barbers = [barberId];
    for (const name of ["B", "C", "D", "E", "F"]) barbers.push(await newBarber(name));
    const race = await racePool(6);
    try {
      for (let round = 0; round < 10; round++) {
        await wipeAppointments();
        const results = await Promise.all(
          barbers.map((barber) => book(race.db, ask({ barberId: barber }), now)),
        );
        expect(results.map((result) => result.status).sort()).toEqual([
          "booked",
          "booked",
          ...Array(4).fill("too_many"),
        ]);
        expect((await counts()).appointments).toBe(2);
      }
    } finally {
      await race.end();
    }
  });

  test("R65: only the scheduled ones that have not started count", async () => {
    await booked({ time: "09:00" });
    await booked({ time: "10:00" });
    const third = () => ask({ time: "14:00" });
    expect(await statusOf(third())).toBe("too_many");
    // the same phone, written in another way
    expect(await statusOf(ask({ time: "14:00", customer: { phone: "11900000000" } }))).toBe(
      "too_many",
    );
    expect(await statusOf(ask({ time: "14:00", customer: { phone: phone(1) } }))).toBe("booked");

    // at exactly 09:00 the first one has started, and the second has not
    const short = { priceCents: 5000, durationMinutes: 60, shortNotice: true };
    const at = new Date("2027-01-05T12:00:00Z");
    expect(await statusOf({ ...ask({ time: "15:00" }), seen: short }, at)).toBe("booked");
    expect(await statusOf({ ...ask({ time: "16:00" }), seen: short }, at)).toBe("too_many");
    await sql(
      "update appointment set status = 'canceled_by_customer' where starts_at = '2027-01-05T13:00Z'",
    );
    expect(await statusOf({ ...ask({ time: "16:00" }), seen: short }, at)).toBe("booked");
  });
});

describe("R62: everything is checked again", () => {
  test("R62: a deactivated service or barber", async () => {
    await setServiceActive(db, serviceId, false);
    expect(await statusOf(ask())).toBe("service_unavailable");
    await setServiceActive(db, serviceId, true);
    await setBarberActive(db, barberId, false);
    expect(await statusOf(ask())).toBe("barber_unavailable");
  });

  test("R62: working hours that changed", async () => {
    await updateBarber(db, barberId, { name: "Caio", hours: everyDay([["13:00", "18:00"]]) });
    expect(await statusOf(ask())).toBe("time_unavailable");
    await updateBarber(db, barberId, { name: "Caio", hours: everyDay([]) });
    expect(await statusOf(ask())).toBe("barber_unavailable");
  });

  test("R62: dates and times that were never offered", async () => {
    for (const [date, time] of [
      [addDays("2027-01-04", 31), "10:00"], // R59
      ["2027-01-03", "10:00"],
      ["2027-01-04", "12:00"], // R58: it starts now
      ["2027-01-04", "09:00"],
      ["2027-01-05", "10:10"], // R24: off the grid
      ["2027-01-05", "17:15"], // it would end after the working hours
      ["2027-01-05", "08:45"],
      ["2027-01-05", "24:00"],
      ["2027-02-30", "10:00"],
      ["0000-01-01", "10:00"],
      ["2027-13-01", "10:00"],
      ["", ""],
      ["' or 1=1", "x"],
    ]) {
      expect(await statusOf(ask({ date, time })), `${date} ${time}`).toBe("time_unavailable");
    }
    expect(await statusOf(ask({ date: addDays("2027-01-04", 30), time: "17:00" }))).toBe("booked");
  });

  test("R62: unknown and malformed ids", async () => {
    for (const id of ["", "abc", "6f9619ff-8b86-d011-b42d-00c04fc964ff"]) {
      expect(await statusOf(ask({ serviceId: id })), id).toBe("service_unavailable");
      expect(await statusOf(ask({ barberId: id })), id).toBe("barber_unavailable");
    }
    expect(await counts()).toEqual(nothing);
  });
});

test("R63: a new price or duration asks for another confirmation, with the new values", async () => {
  await updateService(db, serviceId, { name: "Corte", duration: "60", price: "55" });
  const result = await book(db, ask(), now);
  expect(result).toEqual({
    status: "service_changed",
    service: { id: serviceId, name: "Corte", durationMinutes: 60, priceCents: 5500 },
  });
  await updateService(db, serviceId, { name: "Corte", duration: "45", price: "50" });
  expect(await statusOf(ask())).toBe("service_changed");
  expect(await statusOf({ ...ask(), seen: { ...ask().seen, priceCents: NaN } })).toBe(
    "service_changed",
  );
  expect(await counts()).toEqual(nothing);
  const seen = { priceCents: 5000, durationMinutes: 45, shortNotice: false };
  expect(await statusOf(ask({ seen }))).toBe("booked");
});

describe("R64: the same submission twice", () => {
  test("R64: in sequence, the answer is the same and nothing is written", async () => {
    const { input, appointment } = await booked({ customer: { email: "pessoa@example.com" } });
    const once = await counts();
    expect(await book(db, input, now)).toEqual({ status: "booked", appointment });
    // Even if the service changed, the barber has no more hours and the time has started
    await updateService(db, serviceId, { name: "Outro", duration: "30", price: "99" });
    await updateBarber(db, barberId, { name: "Caio", hours: everyDay([]) });
    const later = new Date("2027-01-05T13:30:00Z");
    expect(await book(db, input, later)).toEqual({ status: "booked", appointment });
    expect(await counts()).toEqual(once);
    expect(once).toEqual({ appointments: 1, events: 1, notices: 2 });
  });

  test("R64: at the same time, one is created and all get the same confirmation", async () => {
    const race = await racePool(8);
    try {
      for (let round = 0; round < 5; round++) {
        await wipeAppointments();
        const input = ask();
        const results = await Promise.all(
          Array.from({ length: 8 }, () => book(race.db, input, now)),
        );
        expect(results[0].status).toBe("booked");
        for (const result of results) expect(result).toEqual(results[0]);
        expect(await counts()).toEqual({ appointments: 1, events: 1, notices: 1 });
      }
    } finally {
      await race.end();
    }
  });

  test("R64: a used code with other data does not book, and brings a new code", async () => {
    const { input } = await booked();
    const other = await newBarber("Téo");
    const beard = await newService("Barba");
    for (const change of [
      { time: "14:00" },
      { date: "2027-01-06" },
      { barberId: other },
      { serviceId: beard },
      { customer: { ...input.customer, phone: phone(7) } },
    ]) {
      const result = await book(db, { ...input, ...change }, now);
      expect(result.status, Object.keys(change)[0]).toBe("new_code");
      if (result.status !== "new_code") continue;
      expect(result.code === input.code).toBe(false);
    }
    expect((await counts()).appointments).toBe(1);
  });

  test("R64: the same code with two barbers at the same instant books only one", async () => {
    const other = await newBarber("Téo");
    const race = await racePool(2);
    try {
      for (let round = 0; round < 10; round++) {
        await wipeAppointments();
        const input = ask();
        const results = await Promise.all([
          book(race.db, input, now),
          book(
            race.db,
            {
              ...input,
              barberId: other,
              customer: ask({ customer: { phone: phone(3) } }).customer,
            },
            now,
          ),
        ]);
        expect(results.map((result) => result.status).sort()).toEqual(["booked", "new_code"]);
        expect((await counts()).appointments).toBe(1);
      }
    } finally {
      await race.end();
    }
  });

  test("R64: repeating the submission of a canceled one neither confirms nor books", async () => {
    const { input } = await booked();
    for (const status of ["canceled_by_customer", "canceled_by_shop", "completed", "no_show"]) {
      await setStatus(status);
      const again = await book(db, input, now);
      expect(again.status, status).toBe("new_code");
      expect((await counts()).appointments).toBe(1);
    }
    await sql("update appointment set status = 'canceled_by_customer'");
    const again = await book(db, input, now);
    // with the new code, the person may book the same time
    if (again.status !== "new_code") throw new Error(again.status);
    expect((await book(db, { ...input, code: again.code }, now)).status).toBe("booked");
  });

  test("R64: a malformed code is refused", async () => {
    for (const code of ["", "abc", "a".repeat(44)]) {
      expect(await statusOf(ask({ code }))).toBe("new_code");
    }
    expect(await counts()).toEqual(nothing);
  });
});

test("R25: changing the service later does not change the appointment", async () => {
  const { input, appointment } = await booked();
  await updateService(db, serviceId, { name: "Corte social", duration: "30", price: "80" });
  expect(await findAppointment(db, input.code)).toEqual(appointment);
});

describe("R20: less than 2 hours before", () => {
  const choice = () => ({ serviceId, barberId, date: "2027-01-05", time: "15:00" });
  test("R20: 1h59 warns, exactly 2 hours do not", async () => {
    const shortNotice = async (at: string) => {
      const result = await findChosenTime(db, { ...choice(), now: new Date(at) });
      return result.status === "found" ? result.shortNotice : result.status;
    };
    expect(await shortNotice("2027-01-05T16:00:00Z")).toBe(false);
    expect(await shortNotice("2027-01-05T16:00:01Z")).toBe(true);
    expect(await shortNotice("2027-01-05T16:01:00Z")).toBe(true);
    expect(await shortNotice("2027-01-05T18:00:00Z")).toBe("time_unavailable");
  });

  test("R20: whoever was not warned is asked again", async () => {
    const at = new Date("2027-01-05T16:01:00Z");
    expect(await statusOf(ask({ time: "15:00" }), at)).toBe("short_notice");
    const seen = { priceCents: 5000, durationMinutes: 60, shortNotice: true };
    expect(await statusOf(ask({ time: "15:00", seen }), at)).toBe("booked");
  });
});

describe("R27: a barber with future appointments is not deactivated", () => {
  test("R27: future refuses; canceled, past and other barbers do not", async () => {
    await booked();
    expect(await setBarberActive(db, barberId, false, now)).toEqual({ status: "has_appointments" });
    expect((await setBarberActive(db, await newBarber("Téo"), false, now)).status).toBe("updated");
    expect((await setBarberActive(db, barberId, true, now)).status).toBe("updated");

    await setStatus("canceled_by_customer");
    expect((await setBarberActive(db, barberId, false, now)).status).toBe("updated");
    await setBarberActive(db, barberId, true, now);
    await setStatus("scheduled");
    const started = new Date("2027-01-05T13:00:00Z");
    expect((await setBarberActive(db, barberId, false, started)).status).toBe("updated");
  });

  test("R27: at the same instant, never both", async () => {
    const race = await racePool(6);
    const outcomes = new Set<string>();
    try {
      for (let round = 0; round < 30; round++) {
        await wipeAppointments();
        await setBarberActive(db, barberId, true, now);
        const bookings = Array.from(
          { length: 3 },
          (_, n) => () =>
            book(race.db, ask({ time: `1${n}:00`, customer: { phone: phone(n) } }), now),
        );
        const off = () => setBarberActive(race.db, barberId, false, now);
        // The order changes, so that each side has the chance to arrive first
        await Promise.all(
          round % 2
            ? [off(), ...bookings.map((run) => run())]
            : [...bookings.map((run) => run()), off()],
        );
        const { rows } = await sql(
          `select active, (select count(*)::int from appointment) as future from barber where id = $1`,
          [barberId],
        );
        expect(rows[0].active || rows[0].future === 0).toBe(true);
        outcomes.add(String(rows[0].active));
      }
      expect([...outcomes].sort()).toEqual(["false", "true"]); // both sides won sometimes
    } finally {
      await race.end();
    }
  });
});

describe.each(["UTC", "Asia/Tokyo"])("R29: process in %s", (zone) => {
  const original = process.env.TZ;
  beforeEach(() => {
    process.env.TZ = zone;
  });
  afterEach(() => {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  });

  test("R29: 09:00 in São Paulo is stored as 12:00 UTC", async () => {
    expect(new Date().getTimezoneOffset()).toBe(zone === "UTC" ? 0 : -540);
    const { appointment } = await booked({ time: "09:00" });
    expect(appointment).toMatchObject({ date: "2027-01-05", time: "09:00" });
    const { rows } = await sql(
      `select to_char(starts_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as starts,
              to_char(ends_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as ends from appointment`,
    );
    expect(rows).toEqual([{ starts: "2027-01-05 12:00", ends: "2027-01-05 13:00" }]);
  });
});

test("the free times leave out what is taken, for the duration that was asked", async () => {
  const short = await newService("Barba", "15");
  await booked({ time: "10:00" });
  const timesOf = async (id: string, date = "2027-01-05") => {
    const result = await findFreeTimes(db, { serviceId: id, barberId, now });
    if (result.status !== "found") throw new Error(result.status);
    return result.days.find((day) => day.date === date)!.times;
  };
  // 60 minutes: 09:15 would enter the appointment; 09:00 ends as it starts
  expect((await timesOf(serviceId)).slice(0, 3)).toEqual(["09:00", "11:00", "11:15"]);
  expect((await timesOf(short)).slice(0, 6)).toEqual([
    "09:00",
    "09:15",
    "09:30",
    "09:45",
    "11:00",
    "11:15",
  ]);
  expect((await timesOf(serviceId, "2027-01-06"))[1]).toBe("09:15");
  await setStatus("canceled_by_shop");
  expect((await timesOf(serviceId))[1]).toBe("09:15");
});

describe("personal data stay in their place", () => {
  const secret = {
    firstName: "Zuleica",
    lastName: "Quaresma",
    phone: "(11) 90000-7391",
    email: "zuleica.q@example.com",
  };
  // Never compared with toContain: a failure would print the text
  const leaks = (text: string, code: string) =>
    ["Zuleica", "Quaresma", "7391", "zuleica", code, hashLinkCode(code)].some((part) =>
      text.includes(part),
    );
  // A temporary rule of the database that refuses this booking
  async function refusing(table: string, condition: string, run: () => Promise<void>) {
    await sql(`alter table ${table} add constraint test_refusal check (${condition}) not valid`);
    try {
      await run();
    } finally {
      await sql(`alter table ${table} drop constraint test_refusal`);
    }
  }
  const failureOf = (input: BookingInput) =>
    book(db, input, now).then(
      (result) => new Error(`unexpected ${result.status}`),
      (error: Error) => error,
    );

  test("a refused row leaves no name, phone, e-mail or code in the error, log or answer", async () => {
    const output: string[] = [];
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation((...parts) => {
        output.push(parts.map((part) => inspect(part, { depth: 10 })).join(" "));
      }),
    );
    const input = ask({ customer: secret });
    try {
      await refusing("appointment", "customer_first_name <> 'Zuleica'", async () => {
        // The refusal does carry the row: without this, the test would prove nothing
        const raw = await sql(
          `insert into appointment (barber_id, service_id, service_name, price_cents, starts_at,
             ends_at, customer_first_name, customer_last_name, customer_phone, cancel_token_hash)
           values ($1, $2, 'Corte', 0, '2027-01-05T13:00Z', '2027-01-05T14:00Z', 'Zuleica', 'Q',
             '11900007391', $3)`,
          [barberId, serviceId, hashLinkCode(newLinkCode())],
        ).catch((error) => error);
        expect(raw.detail.includes("Zuleica")).toBe(true);

        const error = await failureOf(input);
        expect(error.message).toMatch(/^Database failure: \w+ 23514$/);
        expect(leaks(inspect(error, { depth: 10, showHidden: true }), input.code)).toBe(false);
        // What Next calls with the error of an action
        await onRequestError(error, { path: "/agendar", method: "POST", headers: {} }, {
          routerKind: "App Router",
          routePath: "/agendar",
          routeType: "action",
        } as never);
      });
      // The normal paths too: booked, repeated, taken, invalid
      await book(db, input, now);
      await book(db, input, now);
      await book(db, ask({ customer: secret }), now);
      await book(db, ask({ customer: { ...secret, phone: "x" } }), now);
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
    expect(output.some((line) => line.includes("23514"))).toBe(true);
    expect(leaks(output.join("\n"), input.code)).toBe(false);
  });

  test("a failure in the middle leaves nothing behind", async () => {
    const input = ask({ customer: secret });
    for (const [table, condition] of [
      ["appointment_event", "actor <> 'customer'"],
      ["notification", "channel <> 'email'"], // the WhatsApp notice was already accepted
    ]) {
      await refusing(table, condition, async () => {
        expect((await failureOf(input)).message).toMatch(/23514$/);
        expect(await counts(), table).toEqual(nothing);
      });
    }
    // and the same submission works after that
    expect(await statusOf(input)).toBe("booked");
  });

  test("the code is in no column of the database, only its hash", async () => {
    const { input } = await booked({ customer: secret });
    const { rows } = await sql(
      "select table_name from information_schema.tables where table_schema = 'public'",
    );
    let withHash = 0;
    for (const { table_name } of rows) {
      const { rows: found } = await sql(
        `select t::text as line from "${table_name}" t where t::text like '%' || $1 || '%' or t::text like '%' || $2 || '%'`,
        [input.code, hashLinkCode(input.code)],
      );
      expect(found.some((row) => row.line.includes(input.code))).toBe(false);
      withHash += found.length;
    }
    expect(withHash).toBe(1);
  });

  test("the reading by the link has no personal data, and bad codes are all the same", async () => {
    const { input, appointment } = await booked({ customer: secret });
    const read = await findAppointment(db, input.code);
    expect(read).toEqual(appointment);
    expect(leaks(JSON.stringify(read), input.code)).toBe(false);
    for (const code of [newLinkCode(), "", "abc", hashLinkCode(input.code)]) {
      expect(await findAppointment(db, code)).toBeNull();
    }
  });
});
