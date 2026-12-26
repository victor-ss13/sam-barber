import { randomUUID } from "node:crypto";
import { inspect } from "node:util";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import type { Viewer } from "@/server/auth/viewer";
import { book, type BookingInput } from "@/server/booking/book";
import { addDays } from "@/server/booking/calendar";
import { cancelByShop } from "@/server/booking/change-status";
import type { Reservation } from "@/server/booking/reserve";
import {
  bookByStaff,
  findStaffChosenTime,
  findStaffFreeTimes,
} from "@/server/booking/staff-booking";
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
  type Periods,
} from "./booking-helpers";
import { createUser } from "./helpers";

let serviceId = "";
let admin: Viewer;
let ana: Viewer & { role: "barber" }; // barber A
let beto: Viewer & { role: "barber" }; // barber B
beforeEach(async () => {
  await wipe();
  serviceId = await newService();
  admin = { role: "admin", userId: (await createUser("admin")).id };
  [ana, beto] = [await newStaffBarber("Ana"), await newStaffBarber("Beto")];
});
afterAll(async () => {
  await wipe();
  await getPool().end();
});

async function newStaffBarber(name: string, periods?: Periods) {
  const { id: userId, barberId } = await createUser("barber");
  await updateBarber(db, barberId, { name, hours: everyDay(periods) });
  return { role: "barber" as const, userId, barberId };
}

type Overrides = Partial<Parameters<typeof request>[0]>;
// Without the code: the staff does not have one
function ask(overrides: Overrides = {}): Reservation {
  const input: Partial<BookingInput> = request({
    serviceId,
    barberId: ana.barberId,
    ...overrides,
  });
  delete input.code;
  return input as Reservation;
}
const statusOf = async (viewer: Viewer, input: Reservation, at = now) =>
  (await bookByStaff(db, viewer, input, at)).status;
const nothing = { appointments: 0, events: 0, notices: 0 };
const one = { appointments: 1, events: 1, notices: 1 };
const seenShort = { priceCents: 5000, durationMinutes: 60, shortNotice: true };

describe("R9, R15 and R81: for whom each one books", () => {
  test("R9: the event has the person, and the notices are the ones of the customer", async () => {
    for (const [viewer, name] of [
      [admin, "Beto"],
      [beto, "Beto"],
    ] as const) {
      await wipeAppointments();
      const input = ask({ barberId: beto.barberId, customer: { email: "pessoa@example.com" } });
      expect(await bookByStaff(db, viewer, input, now)).toEqual({
        status: "booked",
        appointment: {
          status: "scheduled",
          serviceName: "Corte",
          priceCents: 5000,
          durationMinutes: 60,
          barberName: name,
          startsAt: new Date("2027-01-05T13:00:00Z"),
          date: "2027-01-05",
          time: "10:00",
          channels: ["whatsapp", "email"],
        },
      });
      const events = await sql(
        "select from_status, to_status, actor, user_id from appointment_event",
      );
      expect(events.rows).toEqual([
        { from_status: null, to_status: "scheduled", actor: viewer.role, user_id: viewer.userId },
      ]);
      const notices = await sql("select channel, kind, status from notification order by channel");
      expect(notices.rows).toEqual([
        { channel: "email", kind: "booked", status: "simulated" },
        { channel: "whatsapp", kind: "booked", status: "simulated" },
      ]);
    }
  });

  test("R15 and R81: whatever barber a barber sends, the appointment is their own", async () => {
    for (const sent of [beto.barberId, randomUUID(), "x", "", null as never, {} as never]) {
      await wipeAppointments();
      expect(await statusOf(ana, ask({ barberId: sent }))).toBe("booked");
      const { rows } = await sql("select barber_id from appointment");
      expect(rows).toEqual([{ barber_id: ana.barberId }]);
    }
  });

  test("R15 and R81: no time of another barber is shown to a barber", async () => {
    await updateBarber(db, beto.barberId, { name: "Beto", hours: everyDay([["20:00", "22:00"]]) });
    const choice = { serviceId, now, date: "2027-01-05", time: "20:00" };
    for (const sent of [beto.barberId, randomUUID(), "x"]) {
      const free = await findStaffFreeTimes(db, ana, { ...choice, barberId: sent });
      if (free.status !== "found") throw new Error(free.status);
      expect(free.barber).toMatchObject({ id: ana.barberId, name: "Ana" });
      expect(free.days.flatMap((day) => day.times).some((time) => time >= "18:00")).toBe(false);
      const chosen = await findStaffChosenTime(db, ana, { ...choice, barberId: sent });
      expect(chosen).toMatchObject({ status: "time_unavailable", barber: { id: ana.barberId } });
    }
    const forAdmin = { ...choice, barberId: beto.barberId };
    expect(await findStaffChosenTime(db, admin, forAdmin)).toMatchObject({
      status: "found",
      barber: { name: "Beto" },
    });
  });

  test("R81: the admin books for any active barber, with or without access", async () => {
    const withoutAccess = await newBarber("Caio");
    for (const barberId of [ana.barberId, beto.barberId, withoutAccess]) {
      expect(await statusOf(admin, ask({ barberId }))).toBe("booked");
    }
    await setBarberActive(db, await newBarber("Téo"), false);
    const { rows } = await sql("select id from barber where name = 'Téo'");
    for (const barberId of [rows[0].id, randomUUID(), "x", ""]) {
      expect(await statusOf(admin, ask({ barberId }))).toBe("barber_unavailable");
    }
    expect((await counts()).appointments).toBe(3);
  });

  test("R81: a barber without working hours has nothing to offer", async () => {
    await updateBarber(db, ana.barberId, { name: "Ana", hours: everyDay([]) });
    expect(await statusOf(ana, ask())).toBe("barber_unavailable");
    const choice = { serviceId, barberId: beto.barberId, now };
    expect(await findStaffFreeTimes(db, ana, choice)).toEqual({ status: "barber_unavailable" });
  });

  test("R4: the same mandatory data as the site", async () => {
    const input = ask({ customer: { lastName: " ", phone: "11988887777" } });
    expect(await bookByStaff(db, ana, input, now)).toEqual({
      status: "invalid",
      errors: { lastName: "required", phone: "not_example" },
    });
    expect(await counts()).toEqual(nothing);
  });
});

test("R19, R24, R58, R60 and R62: only the times of the site, for both roles", async () => {
  await updateBarber(db, ana.barberId, {
    name: "Ana",
    hours: everyDay([
      ["09:00", "12:00"],
      ["13:00", "18:00"],
    ]),
  });
  for (const viewer of [ana, admin]) {
    for (const [date, time, rule] of [
      [addDays("2027-01-04", 31), "10:00", "R19"],
      ["2027-01-03", "10:00", "R58, yesterday"],
      ["2027-01-04", "09:00", "R58, started"],
      ["2027-01-04", "12:00", "R58, starts now"],
      ["2027-01-05", "08:45", "R24, before the hours"],
      ["2027-01-05", "17:15", "R24, would end after them"],
      ["2027-01-05", "10:10", "R24, off the grid"],
      ["2027-01-05", "11:30", "R60, through the break"],
      ["2027-02-30", "10:00", "not a date"],
      ["", "", "nothing"],
    ]) {
      expect(await statusOf(viewer, ask({ date, time })), rule).toBe("time_unavailable");
    }
    await setServiceActive(db, serviceId, false);
    expect(await statusOf(viewer, ask())).toBe("service_unavailable");
    await setServiceActive(db, serviceId, true);
    expect(await statusOf(viewer, ask({ serviceId: "x" }))).toBe("service_unavailable");
  }
  expect(await counts()).toEqual(nothing);
  expect(await statusOf(ana, ask({ date: addDays("2027-01-04", 30) }))).toBe("booked");
});

test("R63: a new price or duration asks for another confirmation", async () => {
  await updateService(db, serviceId, { name: "Corte", duration: "60", price: "55" });
  expect(await bookByStaff(db, ana, ask(), now)).toEqual({
    status: "service_changed",
    service: { id: serviceId, name: "Corte", durationMinutes: 60, priceCents: 5500 },
  });
  await updateService(db, serviceId, { name: "Corte", duration: "45", price: "50" });
  expect(await statusOf(admin, ask())).toBe("service_changed");
  expect(await counts()).toEqual(nothing);
  const seen = { priceCents: 5000, durationMinutes: 45, shortNotice: false };
  expect(await statusOf(ana, ask({ seen }))).toBe("booked");
});

test("R20: the 2 hours that passed with the form open ask for another confirmation", async () => {
  const exactly = new Date("2027-01-05T11:00:00Z");
  const late = new Date("2027-01-05T11:00:01Z");
  expect(await statusOf(ana, ask(), late)).toBe("short_notice");
  expect(await statusOf(admin, ask(), late)).toBe("short_notice");
  expect(await counts()).toEqual(nothing);
  expect(await statusOf(ana, ask({ seen: seenShort }), late)).toBe("booked");
  await wipeAppointments();
  expect(await statusOf(ana, ask(), exactly)).toBe("booked");
});

describe("R64: the same submission twice, without a code", () => {
  test("R64: the same answer, and nothing is written, also after the start", async () => {
    for (const email of ["", "pessoa@example.com"]) {
      await wipeAppointments();
      const input = ask({ customer: { email } });
      const first = await bookByStaff(db, ana, input, now);
      const once = await counts();
      expect(once).toEqual({ appointments: 1, events: 1, notices: email ? 2 : 1 });
      expect(await bookByStaff(db, ana, input, now)).toEqual(first);
      // the same phone and e-mail, written in another way
      const written = { firstName: " Pessoa ", phone: "11900000000", email: email.toUpperCase() };
      expect(await bookByStaff(db, ana, ask({ customer: written }), now)).toEqual(first);
      expect(await bookByStaff(db, ana, input, new Date("2027-01-05T13:30:00Z"))).toEqual(first);
      expect(await counts()).toEqual(once);
    }
  });

  test("R64: even if the service and the working hours changed in the meantime", async () => {
    const first = await bookByStaff(db, ana, ask(), now);
    await updateService(db, serviceId, { name: "Outro", duration: "30", price: "99" });
    await updateBarber(db, ana.barberId, { name: "Ana", hours: everyDay([]) });
    expect(await bookByStaff(db, ana, ask(), now)).toEqual(first);
    expect(await counts()).toEqual(one);
  });

  test("R64: 8 at the same time, one is created and all get the same answer", async () => {
    const race = await racePool(8);
    try {
      for (let round = 0; round < 10; round++) {
        await wipeAppointments();
        const results = await Promise.all(
          Array.from({ length: 8 }, () => bookByStaff(race.db, ana, ask(), now)),
        );
        expect(results[0].status).toBe("booked");
        for (const result of results) expect(result).toEqual(results[0]);
        expect(await counts()).toEqual(one);
      }
    } finally {
      await race.end();
    }
  });

  test("R64: anything different, or another person, only reads that it is taken", async () => {
    await bookByStaff(db, ana, ask({ customer: { email: "pessoa@example.com" } }), now);
    const same = { email: "pessoa@example.com" };
    const beard = await newService("Barba");
    for (const [what, viewer, input] of [
      ["name", ana, ask({ customer: { ...same, firstName: "Outra" } })],
      ["last name", ana, ask({ customer: { ...same, lastName: "Outro" } })],
      ["phone", ana, ask({ customer: { ...same, phone: phone(1) } })],
      ["no e-mail", ana, ask()],
      ["e-mail", ana, ask({ customer: { email: "outra@example.com" } })],
      ["service", ana, ask({ customer: same, serviceId: beard })],
      ["another user", admin, ask({ customer: same })],
      ["a time that overlaps", ana, ask({ customer: same, time: "10:15" })],
    ] as const) {
      expect(await bookByStaff(db, viewer, input, now), what).toEqual({ status: "time_taken" });
    }
    expect((await counts()).appointments).toBe(1);
  });

  test("R64: what the customer booked with the same data is not a repetition", async () => {
    await book(db, request({ serviceId, barberId: ana.barberId }), now);
    expect(await bookByStaff(db, ana, ask(), now)).toEqual({ status: "time_taken" });
  });

  test("R64: one that is not scheduled anymore is not confirmed again", async () => {
    await bookByStaff(db, ana, ask(), now);
    for (const status of ["completed", "no_show"]) {
      await setStatus(status);
      expect(await statusOf(ana, ask()), status).toBe("time_taken");
    }
    await setStatus("canceled_by_customer"); // the time is free: this is a new booking
    expect(await statusOf(ana, ask())).toBe("booked");
    expect((await counts()).appointments).toBe(2);
  });
});

describe("R82: the limit of the customer", () => {
  const byCustomer = async (time: string) =>
    (await book(db, request({ serviceId, barberId: beto.barberId, time }), now)).status;

  test("R82: three by the staff, and the customer still has their two", async () => {
    for (const time of ["09:00", "10:00", "11:00"]) {
      expect(await statusOf(time === "11:00" ? admin : ana, ask({ time }))).toBe("booked");
    }
    expect(await byCustomer("09:00")).toBe("booked");
    expect(await byCustomer("10:00")).toBe("booked");
    expect(await byCustomer("11:00")).toBe("too_many");
    expect(await statusOf(ana, ask({ time: "14:00" }))).toBe("booked"); // the staff goes on
  });

  test("R65 and R82: one of the customer, canceled by the staff, does not count", async () => {
    await byCustomer("09:00");
    await byCustomer("10:00");
    const { rows } = await sql("select id from appointment order by starts_at limit 1");
    expect((await cancelByShop(db, beto, rows[0].id, "Motivo de teste")).status).toBe("done");
    expect(await byCustomer("11:00")).toBe("booked");
    expect(await byCustomer("14:00")).toBe("too_many");
  });
});

describe("R83 and personal data", () => {
  const secret = {
    firstName: "Zuleica",
    lastName: "Quaresma",
    phone: "(11) 90000-7391",
    email: "zuleica.q@example.com",
  };
  const hashOf = async () =>
    (await sql("select cancel_token_hash as hash from appointment")).rows.map((row) => row.hash);
  // Never compared with toContain: a failure would print the text
  const leaks = (text: string, hashes: string[] = []) =>
    ["Zuleica", "Quaresma", "7391", "zuleica", ...hashes].some((part) => text.includes(part)) ||
    /[A-Za-z0-9_-]{43}/.test(text); // the shape of a code

  async function refusing(table: string, condition: string, run: () => Promise<void>) {
    await sql(`alter table ${table} add constraint test_refusal check (${condition}) not valid`);
    try {
      await run();
    } finally {
      await sql(`alter table ${table} drop constraint test_refusal`);
    }
  }
  const failureOf = (viewer: Viewer) =>
    bookByStaff(db, viewer, ask({ customer: secret }), now).then(
      (result) => new Error(`unexpected ${result.status}`),
      (error: Error) => error,
    );

  test("R83: the stored hash is valid and unique, and no answer has a code or a hash", async () => {
    const answers = [];
    for (const time of ["09:00", "10:00", "10:00", "11:00"]) {
      answers.push(await bookByStaff(db, ana, ask({ time, customer: secret }), now));
    }
    answers.push(await bookByStaff(db, admin, ask({ customer: secret }), now)); // taken
    const hashes = await hashOf();
    expect(new Set(hashes).size).toBe(3);
    expect(hashes.every((hash) => /^[0-9a-f]{64}$/.test(hash))).toBe(true);
    expect(leaks(JSON.stringify(answers), hashes)).toBe(false);
  });

  test("a failure in the middle leaves nothing, and no personal data in error or log", async () => {
    const output: string[] = [];
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation((...parts) => {
        output.push(parts.map((part) => inspect(part, { depth: 10 })).join(" "));
      }),
    );
    try {
      for (const [table, condition] of [
        ["appointment", "customer_first_name <> 'Zuleica'"],
        ["appointment_event", "actor <> 'barber'"],
        ["notification", "channel <> 'email'"], // the WhatsApp notice was already accepted
      ]) {
        await refusing(table, condition, async () => {
          const error = await failureOf(ana);
          expect(error.message, table).toMatch(/^Database failure: \w+ 23514$/);
          expect(leaks(inspect(error, { depth: 10, showHidden: true }))).toBe(false);
          expect(await counts(), table).toEqual(nothing);
        });
      }
      expect(await statusOf(ana, ask({ customer: secret }))).toBe("booked");
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
    expect(leaks(output.join("\n"), await hashOf())).toBe(false);
  });
});

describe("races: no overlap and no deadlock", () => {
  // A deadlock (40P01) would reject one of the promises
  async function rounds(total: number, run: (race: typeof db, round: number) => Promise<void>) {
    const race = await racePool(8);
    try {
      for (let round = 0; round < total; round++) {
        await wipeAppointments();
        await run(race.db, round);
      }
    } finally {
      await race.end();
    }
  }
  // Each side has the chance to arrive first
  const inTurns = <T>(round: number, tasks: (() => Promise<T>)[]) =>
    Promise.all((round % 2 ? tasks.reverse() : tasks).map((task) => task()));

  test("R5: the customer and the staff ask for the same time", async () => {
    const winners = new Set<string>();
    await rounds(30, async (race, round) => {
      const customer = { serviceId, barberId: ana.barberId, customer: { phone: phone(1) } };
      const results = await inTurns<{ status: string }>(round, [
        () => book(race, request(customer), now),
        () => bookByStaff(race, admin, ask({ time: "10:30" }), now),
        () => book(race, request({ ...customer, time: "09:30" }), now),
        () => bookByStaff(race, ana, ask(), now),
      ]);
      const statuses = results.map((result) => result.status).sort();
      // 09:30 and 10:30 touch, so both of them fit; 10:00 fits alone
      expect([
        ["booked", "booked", "time_taken", "time_taken"],
        ["booked", "time_taken", "time_taken", "time_taken"],
      ]).toContainEqual(statuses);
      const { rows } = await sql(
        `select count(*)::int as total from appointment a join appointment b
         on a.id < b.id and tstzrange(a.starts_at, a.ends_at) && tstzrange(b.starts_at, b.ends_at)`,
      );
      expect(rows[0].total).toBe(0);
      const actors = await sql("select actor from appointment_event");
      for (const { actor } of actors.rows) winners.add(actor);
    });
    expect(winners.has("customer") && winners.size > 1).toBe(true); // both sides won sometimes
  });

  test("R5: two people of the staff, with the same data, create one", async () => {
    const winners = new Set<string>();
    await rounds(30, async (race, round) => {
      const results = await inTurns(round, [
        () => bookByStaff(race, admin, ask(), now),
        () => bookByStaff(race, ana, ask(), now),
      ]);
      expect(results.map((result) => result.status).sort()).toEqual(["booked", "time_taken"]);
      expect(await counts()).toEqual(one);
      winners.add((await sql("select actor from appointment_event")).rows[0].actor);
    });
    expect([...winners].sort()).toEqual(["admin", "barber"]);
  });

  test("R27: the staff books while the barber is deactivated: never both", async () => {
    const outcomes = new Set<string>();
    await rounds(30, async (race, round) => {
      await setBarberActive(db, ana.barberId, true, now);
      // In the even rounds the bookings leave first. In the odd ones the deactivation leaves a
      // little before them: at the same instant it wins about one round in four, and a whole run
      // could pass without it winning
      const headStart = () => new Promise((done) => setTimeout(done, 10));
      const staff = (viewer: Viewer, input: Parameters<typeof bookByStaff>[2]) => () =>
        round % 2
          ? headStart().then(() => bookByStaff(race, viewer, input, now))
          : bookByStaff(race, viewer, input, now);
      await Promise.all(
        [
          staff(admin, ask()),
          staff(ana, ask({ time: "14:00" })),
          () => setBarberActive(race, ana.barberId, false, now),
        ].map((task) => task()),
      );
      const { rows } = await sql("select active from barber where id = $1", [ana.barberId]);
      expect(rows[0].active || (await counts()).appointments === 0).toBe(true);
      outcomes.add(String(rows[0].active));
    });
    expect([...outcomes].sort()).toEqual(["false", "true"]);
  });

  test("R62: the staff books while the working hours change: old or new, never a mix", async () => {
    const outcomes = new Set<string>();
    await rounds(30, async (race, round) => {
      await updateBarber(db, ana.barberId, { name: "Ana", hours: everyDay() });
      const afternoon = { name: "Ana", hours: everyDay([["13:00", "18:00"]]) };
      const [first, second] = await inTurns<{ status: string }>(round, [
        () => bookByStaff(race, ana, ask(), now),
        () => updateBarber(race, ana.barberId, afternoon),
      ]);
      const booking = round % 2 ? second : first;
      expect(["booked", "time_unavailable"]).toContain(booking.status);
      expect((await counts()).appointments).toBe(booking.status === "booked" ? 1 : 0);
      outcomes.add(booking.status);
    });
    expect(outcomes.size).toBe(2);
  });
});
