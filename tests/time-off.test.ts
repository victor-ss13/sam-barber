import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import type { Viewer } from "@/server/auth/viewer";
import { findAppointment } from "@/server/booking/appointment";
import { book } from "@/server/booking/book";
import { addDays } from "@/server/booking/calendar";
import { cancelByCustomer } from "@/server/booking/cancel";
import { cancelByShop, completeAppointment } from "@/server/booking/change-status";
import { findChosenTime, findFreeTimes } from "@/server/booking/offer";
import { listOutsideHours } from "@/server/booking/outside-hours";
import { bookByStaff, findStaffFreeTimes } from "@/server/booking/staff-booking";
import {
  createTimeOff,
  listTimeOff,
  previewTimeOff,
  removeTimeOff,
  timeOffReason,
} from "@/server/booking/time-off";
import type { TimeOffInput } from "@/server/booking/time-off-period";
import { getPool } from "@/server/db/client";
import { updateBarber } from "@/server/staff/barbers";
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
  type Periods,
} from "./booking-helpers";
import { createUser } from "./helpers";

// "now" is Monday 2027-01-04, 12:00 in São Paulo: the first possible day is Monday 2027-01-18
const day = "2027-01-19"; // Tuesday

let serviceId = "";
let caio = "";
let admin: Viewer;
let own: Viewer; // the barber of the time off
beforeEach(async () => {
  await wipe();
  serviceId = await newService();
  caio = await newBarber("Caio");
  admin = { role: "admin", userId: (await createUser("admin")).id };
  own = { role: "barber", userId: (await createUser("barber")).id, barberId: caio };
});
afterAll(async () => {
  await sql("drop trigger if exists time_off_test_failure on appointment_event");
  await sql("drop trigger if exists time_off_test_failure on notification");
  await wipe();
  await getPool().end();
});

const whole = (firstDay = day, lastDay = firstDay): TimeOffInput => ({
  kind: "days",
  firstDay,
  lastDay,
});
const part = (start: string, end: string, on = day): TimeOffInput => ({
  kind: "part",
  day: on,
  start,
  end,
});
const create = (input: TimeOffInput, seen: unknown = [], barberId = caio, at = now) =>
  createTimeOff(db, admin, barberId, input, seen, at);
const preview = (input: TimeOffInput, barberId = caio, at = now) =>
  previewTimeOff(db, admin, barberId, input, at);
// What the admin does on the screen: sees the list and confirms it
async function confirm(input: TimeOffInput, barberId = caio) {
  const shown = await preview(input, barberId);
  if (shown.status !== "preview") throw new Error(shown.status);
  return create(
    input,
    shown.appointments.map(({ id }) => id),
    barberId,
  );
}

let phones = 0;
// Booked long before, so that any day of January is open (R59)
async function booked(time: string, { date = day, barberId = caio, email = "" } = {}) {
  const input = request({
    serviceId,
    barberId,
    date,
    time,
    customer: { phone: phone(++phones), email },
  });
  const result = await book(db, input, now);
  if (result.status !== "booked") throw new Error(result.status);
  const { rows } = await sql(
    "select id from appointment where barber_id = $1 and starts_at = $2::timestamp at time zone 'America/Sao_Paulo'",
    [barberId, `${date} ${time}`],
  );
  return { id: rows[0].id as string, code: input.code };
}
const statuses = async () =>
  (
    await sql(
      `select to_char(starts_at at time zone 'America/Sao_Paulo', 'HH24:MI') as time, status
       from appointment order by starts_at, barber_id`,
    )
  ).rows.map((row) => `${row.time} ${row.status}`);
const timeOffs = async () => (await sql("select count(*)::int as n from time_off")).rows[0].n;
const scheduledInsideTimeOff = async () =>
  (
    await sql(
      `select count(*)::int as n from appointment a join time_off t on t.barber_id = a.barber_id
         and a.starts_at < t.ends_at and a.ends_at > t.starts_at
       where a.status = 'scheduled'`,
    )
  ).rows[0].n;

describe("R85: only the admin, an active barber and a valid period", () => {
  test("R85: accepts whole days up to 90 and refuses the 91st", async () => {
    expect(await preview(whole(day, addDays(day, 89)))).toMatchObject({ status: "preview" });
    expect(await preview(whole(day, addDays(day, 90)))).toEqual({
      status: "invalid",
      errors: { lastDay: "too_long" },
    });
    expect(await create(whole(day, addDays(day, 89)))).toMatchObject({ status: "created" });
  });

  test("R85: starts at most 365 days ahead", async () => {
    expect(await create(whole("2028-01-04"))).toMatchObject({ status: "created" });
    expect(await create(whole("2028-01-05"))).toEqual({
      status: "invalid",
      errors: { firstDay: "too_far" },
    });
    expect(await create(part("10:00", "11:00", "2028-01-05"))).toEqual({
      status: "invalid",
      errors: { day: "too_far" },
    });
  });

  test("R85: quarter hours, end after start and dates that exist", async () => {
    expect(await create(part("10:00", "10:15"))).toMatchObject({ status: "created" });
    for (const [input, errors] of [
      [part("14:10", "15:00"), { start: "invalid" }],
      [part("14:00", "15:05"), { end: "invalid" }],
      [part("14:00", "14:00"), { end: "end_not_after_start" }],
      [part("15:00", "14:00"), { end: "end_not_after_start" }],
      [part("14:00", "15:00", "2027-02-29"), { day: "invalid" }],
      [whole("2027-02-29"), { firstDay: "invalid", lastDay: "invalid" }],
      [whole("2027-02-02", "2027-02-01"), { lastDay: "before_first" }],
      [{ kind: "days" }, { firstDay: "required", lastDay: "required" }],
      [{ kind: "part" }, { day: "required", start: "required", end: "required" }],
      [{ kind: "week" }, { kind: "invalid" }],
    ] as const) {
      expect(await create(input)).toEqual({ status: "invalid", errors });
    }
    expect(await timeOffs()).toBe(1);
  });

  test("R85: a barber cannot, and a deactivated or unknown barber cannot have one", async () => {
    expect(await createTimeOff(db, own, caio, whole(), [], now)).toEqual({ status: "not_allowed" });
    expect(await previewTimeOff(db, own, caio, whole(), now)).toEqual({ status: "not_allowed" });
    await sql("update barber set active = false where id = $1", [caio]);
    for (const id of [caio, randomUUID(), "not-an-id"]) {
      expect(await preview(whole(), id)).toEqual({ status: "barber_unavailable" });
      expect(await create(whole(), [], id)).toEqual({ status: "barber_unavailable" });
    }
    expect(await timeOffs()).toBe(0);
  });
});

describe("R86: 14 days, counted in dates of São Paulo", () => {
  test("R86: today plus 14 is accepted, today plus 13 is not", async () => {
    expect(await create(whole("2027-01-17"))).toEqual({
      status: "invalid",
      errors: { firstDay: "too_soon" },
    });
    expect(await create(part("09:00", "10:00", "2027-01-17"))).toEqual({
      status: "invalid",
      errors: { day: "too_soon" },
    });
    expect(await create(whole("2027-01-18"))).toMatchObject({ status: "created" });
  });

  test("R86: 23:59 and 00:00 of São Paulo, with the server in UTC", async () => {
    vi.stubEnv("TZ", "UTC");
    try {
      // Already the 4th in UTC, still the 3rd in São Paulo
      const late = new Date("2027-01-04T02:59:00Z");
      expect(await preview(whole("2027-01-16"), caio, late)).toMatchObject({ status: "invalid" });
      expect(await preview(whole("2027-01-17"), caio, late)).toMatchObject({ status: "preview" });
      const midnight = new Date("2027-01-04T03:00:00Z");
      expect(await preview(whole("2027-01-17"), caio, midnight)).toMatchObject({
        status: "invalid",
      });
      expect(await preview(whole("2027-01-18"), caio, midnight)).toMatchObject({
        status: "preview",
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  test("R85: whole days go from midnight to midnight of São Paulo", async () => {
    await create(whole(day, "2027-01-20"));
    const { rows } = await sql("select starts_at, ends_at from time_off");
    expect(rows[0].starts_at.toISOString()).toBe("2027-01-19T03:00:00.000Z");
    expect(rows[0].ends_at.toISOString()).toBe("2027-01-21T03:00:00.000Z");
  });
});

describe("R87: two periods of time off of a barber do not overlap", () => {
  test("R87: equal, inside and partial are refused; touching and another barber are not", async () => {
    await create(part("10:00", "14:00"));
    for (const input of [
      part("11:00", "12:00"),
      part("09:00", "15:00"),
      part("09:00", "10:15"),
      part("13:45", "15:00"),
      whole(),
    ]) {
      expect(await preview(input)).toEqual({ status: "overlaps" });
      expect(await create(input)).toEqual({ status: "overlaps" });
    }
    expect(await create(part("09:00", "10:00"))).toMatchObject({ status: "created" });
    expect(await create(part("14:00", "15:00"))).toMatchObject({ status: "created" });
    expect(await create(part("10:00", "14:00"), [], await newBarber("Beto"))).toMatchObject({
      status: "created",
    });
    expect(await timeOffs()).toBe(4);
  });

  test("R87: the database itself refuses it, and also a time out of the quarter", async () => {
    const insert = (start: string, end: string) =>
      sql("insert into time_off (barber_id, starts_at, ends_at) values ($1, $2, $3)", [
        caio,
        start,
        end,
      ]);
    await insert("2027-01-19 13:00Z", "2027-01-19 15:00Z");
    await expect(insert("2027-01-19 14:00Z", "2027-01-19 16:00Z")).rejects.toMatchObject({
      constraint: "time_off_barber_overlap",
    });
    await expect(insert("2027-01-20 14:10Z", "2027-01-20 16:00Z")).rejects.toMatchObject({
      constraint: "time_off_quarter_hour_check",
    });
    await expect(insert("2027-01-20 14:00Z", "2027-01-20 14:00Z")).rejects.toMatchObject({
      constraint: "time_off_order_check",
    });
    await expect(insert("2027-01-19 15:00Z", "2027-01-19 16:00Z")).resolves.toBeTruthy();
  });
});

describe("R88: what is canceled is what takes part of the period", () => {
  test("R88: cancels who starts before, inside or ends after, and not who only touches", async () => {
    // Time off from 10:30 to 14:30; services of 60 minutes
    await booked("09:30"); // ends when it starts
    await booked("10:45");
    await booked("14:00"); // starts inside, ends after
    await booked("15:00");
    await booked("12:00", { barberId: await newBarber("Beto") });
    expect(await confirm(part("10:30", "14:30"))).toEqual({ status: "created", canceled: 2 });
    expect(await statuses()).toEqual([
      "09:30 scheduled",
      "10:45 canceled_by_shop",
      "12:00 scheduled",
      "14:00 canceled_by_shop",
      "15:00 scheduled",
    ]);
    expect(await scheduledInsideTimeOff()).toBe(0);
  });

  test("R88: cancels who starts before and ends inside, and keeps the one that starts at the end", async () => {
    await booked("10:00");
    await booked("14:00");
    expect(await confirm(part("10:30", "14:00"))).toEqual({ status: "created", canceled: 1 });
    expect(await statuses()).toEqual(["10:00 canceled_by_shop", "14:00 scheduled"]);
  });

  test("R88: completed, no-show and canceled ones stay as they are", async () => {
    await booked("09:00");
    await setStatus("completed");
    await booked("11:00");
    await sql("update appointment set status = 'no_show' where status = 'scheduled'");
    const canceled = await booked("13:00");
    await cancelByShop(db, admin, canceled.id, "Motivo de teste");
    const before = await counts();
    expect(await confirm(whole())).toEqual({ status: "created", canceled: 0 });
    expect(await counts()).toEqual(before);
    expect(await statuses()).toEqual([
      "09:00 completed",
      "11:00 no_show",
      "13:00 canceled_by_shop",
    ]);
  });

  test("R88: an appointment that the admin did not see writes nothing and brings the new list", async () => {
    const first = await booked("10:00");
    const shown = await preview(whole());
    expect(shown).toMatchObject({ status: "preview", appointments: [{ id: first.id }] });
    const second = await booked("15:00", { email: "pessoa@example.com" });
    const before = await counts();
    const answer = await create(whole(), [first.id]);
    expect(answer).toMatchObject({
      status: "changed",
      appointments: [{ id: first.id }, { id: second.id }],
    });
    expect([await counts(), await timeOffs()]).toEqual([before, 0]);
    // The list is only compared: more ids than needed, or strange ones, choose nothing
    const other = await booked("11:00", { barberId: await newBarber("Beto") });
    const ids = [first.id, second.id, other.id, randomUUID(), "x", 1, null];
    expect(await create(whole(), ids)).toEqual({ status: "created", canceled: 2 });
    expect(await statuses()).toContain("11:00 scheduled");
  });

  test("R88: when one of the seen is gone, it goes on", async () => {
    const first = await booked("10:00");
    const second = await booked("15:00");
    await cancelByShop(db, admin, first.id, "Motivo de teste");
    expect(await create(whole(), [first.id, second.id])).toEqual({
      status: "created",
      canceled: 1,
    });
  });

  test("R88: repeating the request answers the same, without a new event or notice", async () => {
    const { id } = await booked("10:00");
    const answer = { status: "created", canceled: 1 };
    expect(await create(whole(), [id])).toEqual(answer);
    const before = await counts();
    expect(await create(whole(), [id])).toEqual(answer);
    expect(await create(whole(), [])).toEqual(answer);
    // Even after the deadline of R86 has passed, or the barber was deactivated
    const later = new Date("2027-01-10T15:00:00Z");
    expect(await create(whole(), [id], caio, later)).toEqual(answer);
    await sql("update barber set active = false where id = $1", [caio]);
    expect(await create(whole(), [id])).toEqual(answer);
    expect([await counts(), await timeOffs()]).toEqual([before, 1]);
  });
});

describe("R8, R14 and R18: the cancellation", () => {
  test("R8, R14: one event per appointment and one notice per channel", async () => {
    await booked("10:00", { email: "pessoa@example.com" });
    await booked("15:00");
    await confirm(whole());
    const { rows: events } = await sql(
      `select from_status, to_status, actor, user_id from appointment_event
       where to_status <> 'scheduled'`,
    );
    const expected = {
      from_status: "scheduled",
      to_status: "canceled_by_shop",
      actor: "system",
      user_id: admin.userId,
    };
    expect(events).toEqual([expected, expected]);
    const { rows: notices } = await sql(
      `select channel, status from notification where kind = 'canceled' order by channel`,
    );
    expect(notices).toEqual([
      { channel: "email", status: "simulated" },
      { channel: "whatsapp", status: "simulated" },
      { channel: "whatsapp", status: "simulated" },
    ]);
  });

  test("R18: the reason is stored, and the link of the customer shows only the cancellation", async () => {
    const { code } = await booked("10:00");
    await confirm(whole());
    const { rows } = await sql("select cancel_reason from appointment");
    expect(rows[0].cancel_reason).toBe(timeOffReason);
    const seen = await findAppointment(db, code);
    expect(seen).toMatchObject({ status: "canceled_by_shop" });
    expect(JSON.stringify(seen)).not.toMatch(/folga/i);
  });
});

test("a failure in the middle undoes everything", async () => {
  await booked("10:00");
  await booked("15:00");
  const shown = await preview(whole());
  if (shown.status !== "preview") throw new Error(shown.status);
  const seen = shown.appointments.map(({ id }) => id);
  const before = [await counts(), await statuses()];
  await sql(`create or replace function time_off_test_failure() returns trigger language plpgsql
    as $$ begin raise exception 'forced'; end $$`);
  for (const table of ["appointment_event", "notification"]) {
    await sql(
      `create trigger time_off_test_failure before insert on ${table}
       for each row execute function time_off_test_failure()`,
    );
    await expect(create(whole(), seen)).rejects.toThrow("Database failure");
    expect([await counts(), await statuses()]).toEqual(before);
    expect(await timeOffs()).toBe(0);
    await sql(`drop trigger time_off_test_failure on ${table}`);
  }
  await sql("drop function time_off_test_failure");
});

describe("R89: removing", () => {
  const remove = (id: string, at = now, viewer = admin, barberId = caio) =>
    removeTimeOff(db, viewer, barberId, id, at);
  const list = async (at = now) => (await listTimeOff(db, admin, caio, at))!;

  test("R89: removes a future one; the times come back and the canceled ones do not", async () => {
    await booked("10:00");
    await confirm(whole());
    const [item] = await list();
    expect(item.removable).toBe(true);
    expect(await remove(item.id)).toEqual({ status: "removed" });
    expect(await list()).toEqual([]);
    expect(await statuses()).toEqual(["10:00 canceled_by_shop"]);
    const free = await findFreeTimes(db, { serviceId, barberId: caio, now });
    if (free.status !== "found") throw new Error(free.status);
    expect(free.days.find(({ date }) => date === day)?.times).toContain("10:00");
  });

  test("R89: not one that started or ended, and not one of another barber", async () => {
    await create(whole());
    const [item] = await list();
    const started = new Date("2027-01-19T03:00:00Z");
    expect(await remove(item.id, started)).toEqual({ status: "started" });
    expect((await list(started))[0].removable).toBe(false);
    const past = new Date("2027-01-20T03:00:00Z");
    expect(await remove(item.id, past)).toEqual({ status: "started" });
    expect(await list(past)).toEqual([]);
    const beto = await newBarber("Beto");
    expect(await remove(item.id, now, admin, beto)).toEqual({ status: "not_found" });
    expect(await remove(randomUUID())).toEqual({ status: "not_found" });
    expect(await remove("x")).toEqual({ status: "not_found" });
    expect(await remove(item.id, now, own)).toEqual({ status: "not_allowed" });
    expect(await listTimeOff(db, own, caio, now)).toBeNull();
    expect(await timeOffs()).toBe(1);
  });
});

describe("R90: no time of a time off is offered", () => {
  const timesOf = async (date: string, at: Date) => {
    const free = await findFreeTimes(db, { serviceId, barberId: caio, now: at });
    if (free.status !== "found") throw new Error(free.status);
    return free.days.find((item) => item.date === date)?.times ?? [];
  };

  test("R90: part of a day, whole days and several days, in the site and for the staff", async () => {
    await create(part("12:00", "14:00"));
    await create(whole("2027-01-20", "2027-01-22"));
    const part19 = await timesOf(day, now);
    // The last one that ends at 12:00, and the first one that starts at 14:00
    expect(part19).toEqual(expect.arrayContaining(["11:00", "14:00"]));
    for (const time of ["11:15", "12:00", "13:00", "13:45"]) expect(part19).not.toContain(time);
    for (const date of ["2027-01-20", "2027-01-21", "2027-01-22"]) {
      expect(await timesOf(date, now)).toEqual([]);
    }
    expect((await timesOf("2027-01-23", now))[0]).toBe("09:00");

    const staff = await findStaffFreeTimes(db, own, { serviceId, barberId: caio, now });
    if (staff.status !== "found") throw new Error(staff.status);
    expect(staff.days.find(({ date }) => date === "2027-01-21")?.times).toEqual([]);

    // The final check, with what a screen read before the time off
    for (const [date, time] of [
      [day, "12:00"],
      ["2027-01-21", "10:00"],
    ]) {
      const chosen = { serviceId, barberId: caio, date, time, now };
      expect(await findChosenTime(db, chosen)).toMatchObject({ status: "time_unavailable" });
      const input = request({ serviceId, barberId: caio, date, time });
      // "not available", and not "just taken": the customer does not learn of the time off
      expect(await book(db, input, now)).toEqual({ status: "time_unavailable" });
      expect(await bookByStaff(db, own, input, now)).toEqual({ status: "time_unavailable" });
    }
    expect((await counts()).appointments).toBe(0);
  });
});

describe("R91: outside the working hours", () => {
  const outside = async (viewer = admin) =>
    (await listOutsideHours(db, viewer, caio, now))?.map(({ startsAt }) =>
      startsAt.toISOString().slice(11, 16),
    );
  const hours = async (periods: Periods) => {
    await updateBarber(db, caio, { name: "Caio", hours: everyDay(periods) });
  };

  test("R91: shorter hours, a break in the middle and a day removed", async () => {
    await booked("09:00");
    await booked("11:30");
    await booked("17:00");
    expect(await outside()).toEqual([]);
    await hours([["09:00", "17:00"]]);
    expect(await outside()).toEqual(["20:00"]);
    await hours([
      ["09:00", "12:00"],
      ["13:00", "18:00"],
    ]);
    expect(await outside()).toEqual(["14:30"]); // 11:30 does not end before the break
    await hours([]);
    expect(await outside()).toEqual(["12:00", "14:30", "20:00"]);
  });

  test("R91, R60: two periods that touch hold what goes over them", async () => {
    await booked("11:30");
    await hours([
      ["09:00", "12:00"],
      ["12:00", "18:00"],
    ]);
    expect(await outside()).toEqual([]);
  });

  test("R91: past and canceled ones do not count, and only the admin sees it, masked", async () => {
    await booked("10:00", { date: "2027-01-05" });
    const canceled = await booked("10:00");
    await cancelByShop(db, admin, canceled.id, "Motivo de teste");
    const completed = await booked("12:00");
    await completeAppointment(db, admin, completed.id, new Date("2027-01-19T18:00:00Z"));
    await booked("15:00");
    await hours([]);
    expect(await outside()).toEqual(["13:00", "18:00"]);
    const later = await listOutsideHours(db, admin, caio, new Date("2027-01-06T00:00:00Z"));
    expect(later).toHaveLength(1);
    expect(later![0].customer).toEqual(expect.anything());
    expect(JSON.stringify(later)).not.toContain("Exemplo");
    expect(await outside(own)).toBeUndefined();
  });
});

// Short version of the races: a few rounds each, with the operation of the time off arriving first
// and last. Whatever the order, nothing scheduled stays inside a time off
describe("R88: simultaneous requests", () => {
  let race: Awaited<ReturnType<typeof racePool>>;
  beforeAll(async () => {
    race = await racePool(8);
  });
  afterAll(() => race.end());

  async function rounds(round: (timeOffDelay: number) => Promise<void>) {
    for (const delay of [0, 30, 0, 30]) {
      await sql("delete from notification");
      await sql("delete from appointment_event");
      await sql("delete from appointment");
      await sql("delete from time_off");
      await round(delay);
      expect(await scheduledInsideTimeOff()).toBe(0);
    }
  }
  const later = <T>(ms: number, run: () => Promise<T>) =>
    new Promise<T>((resolve, reject) => setTimeout(() => run().then(resolve, reject), ms));
  const timeOff = (input: TimeOffInput, seen: string[]) =>
    createTimeOff(race.db, admin, caio, input, seen, now);
  const times = ["09:00", "10:00", "11:00", "13:00"];

  test("R88: against bookings of the customer and of the staff", () =>
    rounds(async (delay) => {
      const [off, results] = await Promise.all([
        later(delay, () => timeOff(whole(), [])),
        later(15, () =>
          Promise.all(
            times.map((time, i) => {
              const input = request({
                serviceId,
                barberId: caio,
                date: day,
                time,
                customer: { phone: phone(++phones) },
              });
              return i % 2 ? book(race.db, input, now) : bookByStaff(race.db, admin, input, now);
            }),
          ),
        ),
      ]);
      const expected = off.status === "created" ? "time_unavailable" : "booked";
      expect(["created", "changed"]).toContain(off.status);
      expect(results.map((r) => r.status)).toEqual(times.map(() => expected));
    }));

  test("R88: against the cancellation by link and the staff", () =>
    rounds(async (delay) => {
      const all: Awaited<ReturnType<typeof booked>>[] = [];
      for (const time of times) all.push(await booked(time));
      const [off] = await Promise.all([
        later(delay, () =>
          timeOff(
            whole(),
            all.map(({ id }) => id),
          ),
        ),
        later(15, () =>
          Promise.all(
            all.map(({ id, code }, i) => {
              if (i === 0) return cancelByCustomer(race.db, code, now);
              if (i === 1) return cancelByShop(race.db, admin, id, "Motivo de teste");
              if (i === 2)
                return completeAppointment(race.db, admin, id, new Date("2027-01-20T00:00:00Z"));
              return null;
            }),
          ),
        ),
      ]);
      const { rows } = await sql(
        `select count(*) filter (where actor = 'system')::int as system,
           count(*) filter (where to_status <> 'scheduled')::int as changes from appointment_event`,
      );
      expect(off).toEqual({ status: "created", canceled: rows[0].system });
      expect(rows[0].changes).toBe(times.length); // one change each, never two
    }));

  // Without the race: a booking that holds the barber and has not committed yet
  test("R88: waits for a booking in progress, and sees it", async () => {
    const client = await getPool().connect();
    try {
      await client.query("begin");
      await client.query("select id from barber where id = $1 for update", [caio]);
      let answered = false;
      const off = timeOff(whole(), []).finally(() => (answered = true));
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(answered).toBe(false);
      await client.query(
        `insert into appointment (barber_id, service_id, service_name, price_cents, starts_at,
           ends_at, customer_first_name, customer_last_name, customer_phone, cancel_token_hash)
         values ($1, $2, 'Corte', 5000, '2027-01-19 13:00Z', '2027-01-19 14:00Z', 'Pessoa',
           'Exemplo', '11900000000', repeat('a', 64))`,
        [caio, serviceId],
      );
      await client.query("commit");
      expect(await off).toMatchObject({ status: "changed" });
    } finally {
      client.release();
    }
  });

  test("R87: two that overlap, and the same one many times", () =>
    rounds(async () => {
      const seen = [(await booked("11:00")).id];
      const results = await Promise.all(
        ["09:00", "10:00", "09:00", "10:00"].map((start) => timeOff(part(start, "15:00"), seen)),
      );
      expect(results.filter((r) => r.status === "created")).toHaveLength(2);
      expect(results.filter((r) => r.status === "overlaps")).toHaveLength(2);
      expect(await timeOffs()).toBe(1);
      expect((await counts()).events).toBe(2); // the booking and one cancellation
    }));

  test("R88: against a change of the working hours", () =>
    rounds(async (delay) => {
      const seen = [(await booked("11:00")).id];
      const [off, hours] = await Promise.all([
        later(delay, () => timeOff(whole(), seen)),
        later(15, () => updateBarber(race.db, caio, { name: "Caio", hours: everyDay() })),
      ]);
      expect([off.status, hours.status]).toEqual(["created", "updated"]);
    }));
});
