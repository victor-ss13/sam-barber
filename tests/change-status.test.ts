// What the staff does with an appointment: cancel, complete, record a no-show and correct
import { randomUUID } from "node:crypto";
import { inspect } from "node:util";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import { onRequestError } from "@/instrumentation";
import type { Viewer } from "@/server/auth/viewer";
import { findAgendaItem, readAgenda } from "@/server/booking/agenda";
import { findAppointment } from "@/server/booking/appointment";
import { book } from "@/server/booking/book";
import { cancelByCustomer } from "@/server/booking/cancel";
import {
  cancelByShop,
  completeAppointment,
  correctResult,
  lockForStaff,
  parseReason,
  recordNoShow,
} from "@/server/booking/change-status";
import { hashLinkCode } from "@/server/booking/link-code";
import { findFreeTimes } from "@/server/booking/offer";
import { appointmentStatuses } from "@/server/db/business-schema";
import { getPool } from "@/server/db/client";
import { setBarberActive } from "@/server/staff/barbers";
import {
  db,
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
import { createUser } from "./helpers";

// The appointment is on 2027-01-05 at 10:00 in São Paulo, 13:00 UTC, with 60 minutes
const start = new Date("2027-01-05T13:00:00Z");
const secondBefore = new Date(start.getTime() - 1000);
const during = new Date("2027-01-05T13:30:00Z");
const after = new Date("2027-01-06T13:00:00Z");
const reason = "Zyxmotivo: o barbeiro adoeceu";

let serviceId = "";
let a = "";
let b = "";
let admin: Viewer;
let barberA: Viewer;
let barberB: Viewer;
beforeEach(async () => {
  await wipe();
  serviceId = await newService();
  a = await newBarber("Ana");
  b = await newBarber("Beto");
  // The users are only for the record of who did it
  const user = async () => (await createUser("admin")).id;
  admin = { role: "admin", userId: await user() };
  barberA = { role: "barber", userId: await user(), barberId: a };
  barberB = { role: "barber", userId: await user(), barberId: b };
});
afterAll(async () => {
  await wipe();
  await getPool().end();
});

type Overrides = Partial<Parameters<typeof request>[0]>;
// With an e-mail, so that there are two channels
const ask = (overrides: Overrides = {}) =>
  request({
    serviceId,
    barberId: a,
    ...overrides,
    customer: { email: "zyxcorreio@example.com", ...overrides.customer },
  });
async function booked(overrides: Overrides = {}) {
  const input = ask(overrides);
  const result = await book(db, input, now);
  if (result.status !== "booked") throw new Error(result.status);
  const { rows } = await sql("select id from appointment where cancel_token_hash = $1", [
    hashLinkCode(input.code),
  ]);
  return { id: rows[0].id as string, code: input.code };
}
// Everything that an operation could write
const stored = async () => ({
  appointments: (await sql("select * from appointment order by id")).rows,
  events: (await sql("select * from appointment_event order by id")).rows,
  notices: (await sql("select * from notification order by id")).rows,
});
// Compared as a boolean: a failure of toEqual would print names, phones and the reason
const same = (one: unknown, other: unknown) =>
  inspect(one, { depth: null, maxArrayLength: null }) ===
  inspect(other, { depth: null, maxArrayLength: null });
const rowOf = async (id: string) =>
  (await sql("select status, cancel_reason from appointment where id = $1", [id])).rows[0];
const eventsAfterBooking = async () =>
  (
    await sql(
      `select from_status, to_status, actor, user_id from appointment_event
       where from_status is not null order by created_at`,
    )
  ).rows;
const canceledNotices = async () =>
  (
    await sql(
      "select channel, status from notification where kind = 'canceled' order by channel desc",
    )
  ).rows;

const operations = {
  cancel: {
    to: "canceled_by_shop",
    run: (v, id, at) => (void at, cancelByShop(db, v, id, reason)),
  },
  complete: { to: "completed", run: (v, id, at) => completeAppointment(db, v, id, at) },
  "record a no-show": { to: "no_show", run: (v, id, at) => recordNoShow(db, v, id, at) },
  "correct to completed": {
    to: "completed",
    run: (v, id) => correctResult(db, v, id, "completed"),
  },
  "correct to no-show": { to: "no_show", run: (v, id) => correctResult(db, v, id, "no_show") },
} satisfies Record<
  string,
  { to: string; run: (viewer: Viewer, id: string, at: Date) => Promise<{ status: string }> }
>;
type Operation = keyof typeof operations;
const names = Object.keys(operations) as Operation[];

describe("section 4: every state, operation and role", () => {
  // The rows of the table that belong to the staff. Everything else is refused
  const table: [from: string, operation: Operation, role: "admin" | "both"][] = [
    ["scheduled", "cancel", "both"],
    ["scheduled", "complete", "both"],
    ["scheduled", "record a no-show", "both"],
    ["completed", "correct to no-show", "admin"], // R35
    ["no_show", "correct to completed", "admin"],
  ];
  const cases = (["admin", "barber"] as const).flatMap((role) =>
    appointmentStatuses.flatMap((from) => names.map((name) => ({ role, from, name }))),
  );

  test.each(cases)("$role, $from: $name", async ({ role, from, name }) => {
    const viewer = role === "admin" ? admin : barberA;
    const { id } = await booked();
    await setStatus(from);
    const before = await stored();
    const { to, run } = operations[name];
    const { status } = await run(viewer, id, during);

    if (table.some(([f, n, who]) => f === from && n === name && (who === "both" || who === role))) {
      expect(status).toBe("done");
      expect((await rowOf(id)).status).toBe(to);
      expect((await rowOf(id)).cancel_reason === (name === "cancel" ? reason : null)).toBe(true);
      expect(await eventsAfterBooking()).toEqual([
        { from_status: from, to_status: to, actor: role, user_id: viewer.userId },
      ]);
      // R13 and R14: only the cancellation tells the customer, once per channel
      expect(await canceledNotices()).toEqual(
        name === "cancel"
          ? [
              { channel: "whatsapp", status: "simulated" },
              { channel: "email", status: "simulated" },
            ]
          : [],
      );
      return;
    }
    const correction = name.startsWith("correct");
    const answer =
      correction && role === "barber" ? "not_allowed" : from === to ? "done" : "state_changed";
    expect(status).toBe(answer);
    expect(same(await stored(), before)).toBe(true);
  });

  test("the change keeps every other column of the appointment", async () => {
    const { id } = await booked();
    const [before] = (await stored()).appointments;
    await cancelByShop(db, admin, id, reason);
    const [row] = (await stored()).appointments;
    const changed = Object.keys(before).filter((key) => !same(before[key], row[key]));
    expect(changed.sort()).toEqual(["cancel_reason", "status"]);
  });

  test("R35: a correction only goes to a result, whatever the browser sends", async () => {
    const { id } = await booked();
    for (const from of ["completed", "no_show"]) {
      await setStatus(from);
      const before = await stored();
      for (const to of ["scheduled", "canceled_by_shop", "", null, undefined, {}]) {
        expect(await correctResult(db, admin, id, to as never)).toEqual({ status: "not_found" });
      }
      expect(same(await stored(), before)).toBe(true);
    }
  });
});

describe("R15 and R75: only the own agenda", () => {
  test("of another barber, unknown and malformed have the same answer, and nothing changes", async () => {
    const { id } = await booked({ barberId: b });
    for (const from of ["scheduled", "completed", "no_show", "canceled_by_shop"]) {
      await setStatus(from);
      const before = await stored();
      for (const name of names) {
        const answers = [];
        for (const target of [id, randomUUID(), "x", "", `${id}'`, null as never, {} as never]) {
          answers.push(await operations[name].run(barberA, target, during));
        }
        const status = name.startsWith("correct") ? "not_allowed" : "not_found";
        expect(answers, `${name}, ${from}`).toEqual(answers.map(() => ({ status })));
      }
      // The reason is looked at first, so it does not tell them apart either
      for (const target of [id, randomUUID(), "x"]) {
        expect(await cancelByShop(db, barberA, target, "")).toEqual({
          status: "invalid",
          error: "required",
        });
      }
      expect(same(await stored(), before)).toBe(true);
    }
    // The appointment exists: its own barber can
    await setStatus("scheduled");
    expect((await completeAppointment(db, barberB, id, during)).status).toBe("done");
  });

  test("a viewer that the types forbid changes nothing", async () => {
    const { id } = await booked();
    const before = await stored();
    const { userId } = admin;
    for (const viewer of [
      { role: "barber", userId },
      { role: "customer", userId },
      { role: "ADMIN", userId, barberId: undefined },
      { role: "barber", userId, barberId: randomUUID() },
      {},
    ] as Viewer[]) {
      for (const name of names) {
        const { status } = await operations[name].run(viewer, id, during);
        expect(status).toBe(name.startsWith("correct") ? "not_allowed" : "not_found");
      }
    }
    expect(same(await stored(), before)).toBe(true);
  });

  test("R55: the barber deactivated after the access check changes nothing", async () => {
    const { id } = await booked();
    await sql("update barber set active = false where id = $1", [a]);
    const before = await stored();
    for (const name of ["cancel", "complete", "record a no-show"] as const) {
      expect(await operations[name].run(barberA, id, during)).toEqual({ status: "not_found" });
    }
    expect(same(await stored(), before)).toBe(true);
    // The admin still can: the agenda of a deactivated barber stays (R72)
    expect((await completeAppointment(db, admin, id, during)).status).toBe("done");
  });

  test("the filter is in the query that locks, and only the appointment is locked", () => {
    const text = (viewer: Viewer) => lockForStaff(db, viewer, randomUUID()).toSQL().sql;
    expect(text(barberA)).toMatch(
      /where \("appointment"."id" = \$1 and \("barber"."id" = \$2 and "barber"."active" = \$3\)\) for update of "appointment"$/,
    );
    expect(text(admin)).toMatch(/where "appointment"."id" = \$1 for update of "appointment"$/);
    expect(text(admin)).not.toMatch(/cancel_token_hash|customer_phone|customer_last_name/);
  });

  test("does not wait for whoever holds the barber, the service or another appointment", async () => {
    const mine = await booked();
    const theirs = await booked({ barberId: b, customer: { phone: phone(1) } });
    const other = await getPool().connect();
    try {
      await other.query("begin");
      await other.query("select 1 from barber for update");
      await other.query("select 1 from service for update");
      await other.query("select 1 from appointment where id = $1 for update", [theirs.id]);
      expect((await cancelByShop(db, barberA, mine.id, reason)).status).toBe("done");
      expect((await cancelByShop(db, barberA, theirs.id, reason)).status).toBe("not_found");
    } finally {
      await other.query("rollback");
      other.release();
    }
  }, 15_000);
});

describe("the clock", () => {
  test("R22 and R79: a second before the start is refused, the instant of the start is accepted", async () => {
    for (const run of [completeAppointment, recordNoShow]) {
      for (const viewer of [admin, barberA]) {
        await wipeAppointments();
        const { id } = await booked();
        const before = await stored();
        for (const early of [now, secondBefore, new Date(start.getTime() - 1)]) {
          expect(await run(db, viewer, id, early)).toEqual({ status: "too_early" });
        }
        expect(same(await stored(), before)).toBe(true);
        expect(await run(db, viewer, id, start)).toEqual({ status: "done" });
      }
    }
  });

  // The operation does not take the clock at all: what changes is the appointment
  test.each([
    ["1 hour before", "interval '1 hour'"],
    ["during", "interval '-30 minutes'"],
    ["after the end", "interval '-3 days'"],
  ])("R77: cancels %s", async (_when, distance) => {
    for (const viewer of [admin, barberA]) {
      await wipeAppointments();
      const { id } = await booked();
      await sql(
        `update appointment set starts_at = t, ends_at = t + interval '1 hour'
         from (select date_bin('15 minutes', now() + ${distance}, '2000-01-01Z') as t) as x`,
      );
      expect((await cancelByShop(db, viewer, id, reason)).status).toBe("done");
    }
  });
});

describe("R10, R17 and R78: the reason", () => {
  const refused: [string, unknown, string][] = [
    ["empty", "", "required"],
    ["only spaces", " \t\r\n\u00a0\ufeff ", "required"],
    ["missing", undefined, "required"],
    ["not a text", { length: 3 }, "required"],
    ["501 characters", "x".repeat(501), "too_long"],
    ["501 emojis", "😀".repeat(501), "too_long"],
    ["\\0", "a\u0000b", "control_chars"],
    ["\\x85, a space only for Postgres", "a\u0085", "control_chars"],
  ];
  test.each(refused)("%s is refused, and nothing is written", async (_name, input, error) => {
    const { id } = await booked();
    const before = await stored();
    for (const viewer of [admin, barberA]) {
      expect(await cancelByShop(db, viewer, id, input)).toEqual({ status: "invalid", error });
    }
    expect(same(await stored(), before)).toBe(true);
  });

  const accepted: [string, string, string?][] = [
    ["1 character", "x"],
    ["500 characters", "x".repeat(500)],
    ["500 emojis, which are 1000 units in JavaScript", "😀".repeat(500)],
    ["500 with spaces around", `  ${"x".repeat(500)}\n`, "x".repeat(500)],
    ["several lines", "um\r\n\r\ndois\ttrês", "um\n\ndois\ttrês"],
    ["500 with the line breaks of a form", "x\r\n".repeat(250), "x\n".repeat(250).trim()],
    ["an accent as a separate character", "na\u0303o", "não"],
    ["what looks like SQL and HTML", `'; drop table x; -- <b>"`],
  ];
  test.each(accepted)("%s is stored", async (_name, input, expected = input) => {
    const { id } = await booked();
    expect((await cancelByShop(db, barberA, id, input)).status).toBe("done");
    expect((await rowOf(id)).cancel_reason).toBe(expected);
  });

  test("whatever the server accepts, the database accepts too", async () => {
    // Every character of the BMP that either of them may take for a space, at the two ends
    const spaces = Array.from({ length: 0xffff }, (_, n) => String.fromCharCode(n + 1)).filter(
      (one) => /[\s\p{Z}\p{Cc}\p{Cf}]/u.test(one),
    );
    const kept = spaces.flatMap((one) => {
      const parsed = parseReason(`${one}x${one}`);
      return parsed.ok ? [parsed.reason] : [];
    });
    const { rows } = await sql(
      `select count(*)::int as bad from unnest($1::text[]) as r where r ~ '^\\s|\\s$'`,
      [kept],
    );
    expect(kept.length).toBeGreaterThan(20);
    expect(rows[0].bad).toBe(0);
  });

  test("the database refuses by itself, without the server", async () => {
    await booked();
    const set = (status: string, text: string | null) =>
      sql("update appointment set status = $1, cancel_reason = $2", [status, text]).then(
        () => "accepted",
        (error) => error.constraint,
      );
    const byStatus = "appointment_cancel_reason_status_check";
    const byText = "appointment_cancel_reason_text_check";
    expect(await set("canceled_by_shop", null)).toBe(byStatus);
    for (const status of ["scheduled", "canceled_by_customer", "completed", "no_show"]) {
      expect(await set(status, "x"), status).toBe(byStatus);
    }
    for (const text of ["", " ", " x", "x ", "x\n", "\nx", "\tx", "x".repeat(501)]) {
      expect(await set("canceled_by_shop", text), JSON.stringify(text.slice(0, 5))).toBe(byText);
    }
    for (const text of ["x", "x".repeat(500), "😀".repeat(500), "um\n\ndois", "um \n dois"]) {
      expect(await set("canceled_by_shop", text)).toBe("accepted");
    }
  });
});

describe("R80: repeating", () => {
  test.each(names)("%s: the same answer, and nothing else is written", async (name) => {
    const { id } = await booked();
    if (name === "correct to completed") await setStatus("no_show");
    if (name === "correct to no-show") await setStatus("completed");
    const first = await operations[name].run(admin, id, during);
    expect(first.status).toBe("done");
    const before = await stored();
    for (const at of [during, after]) {
      expect(await operations[name].run(admin, id, at)).toEqual(first);
    }
    expect(same(await stored(), before)).toBe(true);
  });

  test("the first reason stays, also when another person repeats", async () => {
    const { id } = await booked();
    await cancelByShop(db, barberA, id, reason);
    const before = await stored();
    for (const viewer of [barberA, admin]) {
      expect((await cancelByShop(db, viewer, id, "Outro motivo")).status).toBe("done");
    }
    expect(same(await stored(), before)).toBe(true);
    expect((await rowOf(id)).cancel_reason === reason).toBe(true);
  });

  test("R35: the late repetition of a result does not undo the correction", async () => {
    const { id } = await booked();
    await completeAppointment(db, barberA, id, during);
    await correctResult(db, admin, id, "no_show");
    expect(await completeAppointment(db, barberA, id, during)).toEqual({ status: "state_changed" });
    await correctResult(db, admin, id, "completed");
    expect(await eventsAfterBooking()).toEqual([
      {
        from_status: "scheduled",
        to_status: "completed",
        actor: "barber",
        user_id: barberA.userId,
      },
      { from_status: "completed", to_status: "no_show", actor: "admin", user_id: admin.userId },
      { from_status: "no_show", to_status: "completed", actor: "admin", user_id: admin.userId },
    ]);
  });
});

describe("simultaneous requests", () => {
  // A deadlock would be an exception, and Promise.all would let it through to the test
  async function rounds(
    many: number,
    connections: number,
    run: (raceDb: typeof db, round: number) => Promise<void>,
  ) {
    const race = await racePool(connections);
    try {
      for (let round = 0; round < many; round++) {
        await wipeAppointments();
        await run(race.db, round);
      }
    } finally {
      await race.end();
    }
  }
  // Each round starts the requests in another order
  async function together<T>(round: number, runs: (() => Promise<T>)[]): Promise<T[]> {
    const order = runs.map((_, n) => (n + round) % runs.length);
    const results: T[] = [];
    await Promise.all(order.map(async (n) => void (results[n] = await runs[n]())));
    return results;
  }

  test("R80: the customer and the shop cancel at the same time, 30 rounds", async () => {
    const winners = new Set<string>();
    await rounds(30, 6, async (raceDb, round) => {
      const { id, code } = await booked();
      const results = await together<{ status: string }>(round, [
        () => cancelByCustomer(raceDb, code, now),
        () => cancelByShop(raceDb, barberA, id, reason),
        () => cancelByCustomer(raceDb, code, now),
        () => cancelByShop(raceDb, admin, id, "Outro"),
      ]);
      const { status, cancel_reason } = await rowOf(id);
      winners.add(status);
      const byShop = status === "canceled_by_shop";
      expect(byShop || status === "canceled_by_customer").toBe(true);
      expect(cancel_reason !== null).toBe(byShop);
      expect(results.map((result) => result.status)).toEqual(
        ["canceled", "done", "canceled", "done"].map((answer) =>
          answer === "done" && !byShop ? "state_changed" : answer,
        ),
      );
      expect(await eventsAfterBooking()).toHaveLength(1);
      expect(await canceledNotices()).toHaveLength(byShop ? 2 : 0);
    });
    // Otherwise the race did not happen
    expect(winners.size).toBe(2);
  });

  test("R80: complete and no-show at the same time, 30 rounds", async () => {
    await rounds(30, 6, async (raceDb, round) => {
      const { id } = await booked();
      const results = await together(round, [
        () => completeAppointment(raceDb, barberA, id, during),
        () => recordNoShow(raceDb, admin, id, during),
        () => completeAppointment(raceDb, admin, id, during),
        () => recordNoShow(raceDb, barberA, id, during),
      ]);
      const completed = (await rowOf(id)).status === "completed";
      expect(results.map((result) => result.status)).toEqual(
        [completed, !completed, completed, !completed].map((won) =>
          won ? "done" : "state_changed",
        ),
      );
      expect(await eventsAfterBooking()).toHaveLength(1);
      expect(await canceledNotices()).toEqual([]);
    });
  });

  test("R80: many cancellations by the staff, with different reasons, 10 rounds", async () => {
    await rounds(10, 12, async (raceDb, round) => {
      const { id } = await booked();
      const results = await together(
        round,
        Array.from(
          { length: 12 },
          (_, n) => () => cancelByShop(raceDb, n % 2 ? admin : barberA, id, `Motivo ${n}`),
        ),
      );
      for (const result of results) expect(result).toEqual(results[0]);
      expect(results[0].status).toBe("done");
      expect((await rowOf(id)).cancel_reason).toMatch(/^Motivo \d+$/);
      expect(await eventsAfterBooking()).toHaveLength(1);
      expect(await canceledNotices()).toHaveLength(2);
    });
  });

  test("R35: two opposite corrections and a repetition keep the events in order", async () => {
    await rounds(20, 6, async (raceDb, round) => {
      const { id } = await booked();
      await completeAppointment(db, barberA, id, during);
      await together(round, [
        () => correctResult(raceDb, admin, id, "no_show"),
        () => correctResult(raceDb, admin, id, "completed"),
        () => correctResult(raceDb, admin, id, "no_show"),
        () => correctResult(raceDb, admin, id, "completed"),
      ]);
      // Each event starts in the state where the one before ended
      const events = await eventsAfterBooking();
      expect(events.map((event) => event.from_status)).toEqual([
        "scheduled",
        ...events.slice(0, -1).map((event) => event.to_status),
      ]);
      expect((await rowOf(id)).status).toBe(events.at(-1).to_status);
    });
  });

  test("R5: the shop cancels while others book the time and the barber is turned off, 20 rounds", async () => {
    await rounds(20, 8, async (raceDb, round) => {
      await sql("update barber set active = true");
      const { id } = await booked();
      const bookings = ["10:00", "10:15", "09:15", "10:00"].map(
        (time, n) => () => book(raceDb, ask({ time, customer: { phone: phone(n + 1) } }), now),
      );
      const [canceled, turnedOff, ...others] = await together<{ status: string }>(round, [
        () => cancelByShop(raceDb, admin, id, reason),
        () => setBarberActive(raceDb, a, false, now),
        ...bookings,
      ]);
      expect(canceled.status).toBe("done");
      expect(["updated", "has_appointments"]).toContain(turnedOff.status);
      for (const { status } of others) {
        expect(["booked", "time_taken", "barber_unavailable"]).toContain(status);
      }
      const { rows } = await sql(
        `select count(*)::int as pairs from appointment x join appointment y
           on x.id < y.id and x.barber_id = y.barber_id
           and x.starts_at < y.ends_at and y.starts_at < x.ends_at
         where x.status = 'scheduled' and y.status = 'scheduled'`,
      );
      expect(rows[0].pairs).toBe(0);
      expect(await canceledNotices()).toHaveLength(2);
    });
  });
});

test("a failure in the notice or in the event undoes everything", async () => {
  const { id } = await booked();
  const before = await stored();
  const broken = [
    ["notification", "kind <> 'canceled'", () => cancelByShop(db, barberA, id, reason)],
    ["appointment_event", "from_status is null", () => cancelByShop(db, barberA, id, reason)],
    ["appointment_event", "from_status is null", () => recordNoShow(db, barberA, id, during)],
  ] as const;
  for (const [table, check, run] of broken) {
    await sql(`alter table ${table} add constraint test_refusal check (${check}) not valid`);
    try {
      await expect(run()).rejects.toThrow(/^Database failure: \w+ 23514$/);
    } finally {
      await sql(`alter table ${table} drop constraint test_refusal`);
    }
    expect(same(await stored(), before)).toBe(true);
  }
});

test("R5: only the cancellation gives the time back", async () => {
  const offered = async () => {
    const result = await findFreeTimes(db, { serviceId, barberId: a, now });
    if (result.status !== "found") throw new Error(result.status);
    return result.days.find((day) => day.date === "2027-01-05")!.times.includes("10:00");
  };
  const another = async () => (await book(db, ask({ customer: { phone: phone(1) } }), now)).status;

  const { id } = await booked();
  expect(await offered()).toBe(false);
  for (const change of [
    () => completeAppointment(db, barberA, id, during),
    () => correctResult(db, admin, id, "no_show"),
  ]) {
    await change();
    expect(await offered()).toBe(false);
    expect(await another()).toBe("time_taken");
  }
  await wipeAppointments();
  const canceled = await booked();
  await cancelByShop(db, barberA, canceled.id, reason);
  expect(await offered()).toBe(true);
  expect(await another()).toBe("booked");
});

test("R14: without an e-mail, only the WhatsApp notice", async () => {
  const { id } = await booked({ customer: { email: "" } });
  const result = await cancelByShop(db, admin, id, reason);
  expect(result).toMatchObject({ status: "done", notice: { channels: ["whatsapp"] } });
  expect(await canceledNotices()).toEqual([{ channel: "whatsapp", status: "simulated" }]);
});

test("R18 and R78: the reason goes to the details of the staff and to nowhere else", async () => {
  const output: string[] = [];
  const show = (value: unknown) => inspect(value, { depth: 10, showHidden: true });
  const { id, code } = await booked({
    customer: { firstName: "Pessoa Segundonome", lastName: "Zyxsobrenome", phone: phone(8642) },
  });
  const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
    vi.spyOn(console, method).mockImplementation((...parts) => {
      output.push(...parts.map(show));
    }),
  );
  let printed = 0;
  try {
    // The database refuses, with the whole row in the detail of the error
    await sql("alter table appointment add constraint test_refusal check (cancel_reason is null)");
    const error = await cancelByShop(db, barberA, id, reason).then(
      () => new Error("unexpected"),
      (caught: Error) => caught,
    );
    await sql("alter table appointment drop constraint test_refusal");
    expect(error.message).toMatch(/^Database failure: \w+ 23514$/);
    output.push(show(error));
    await onRequestError(
      error,
      { path: `/equipe/agenda/${id}/cancelar`, method: "POST", headers: {} },
      { routerKind: "App Router", routePath: "/equipe/agenda/[id]", routeType: "action" } as never,
    );
    printed = output.length;

    const first = await cancelByShop(db, barberA, id, reason);
    expect(first).toMatchObject({ status: "done", notice: { firstWord: "Pessoa" } });
    output.push(
      show(first), // what the notice is made of
      show(await cancelByShop(db, barberA, id, reason)),
      show(await cancelByShop(db, barberB, id, reason)),
      show(await completeAppointment(db, barberA, id, during)),
      show(await findAppointment(db, code)), // the page of the link
      show(await cancelByCustomer(db, code, now)),
      show(await readAgenda(db, admin, { date: "2027-01-05", now })),
      show((await sql("select * from notification")).rows),
      show((await sql("select * from appointment_event")).rows),
    );
  } finally {
    await sql("alter table appointment drop constraint if exists test_refusal");
    for (const spy of spies) spy.mockRestore();
  }
  expect(printed).toBeGreaterThan(1);
  const secrets = ["Zyxmotivo", "Segundonome", "Zyxsobrenome", "8642", "zyxcorreio"];
  const found = secrets.filter((secret) => output.join("\n").includes(secret));
  expect([...found, ...(output.join("\n").includes(hashLinkCode(code)) ? ["hash"] : [])]).toEqual(
    [],
  );
  // The search itself finds it where it should be
  for (const viewer of [admin, barberA]) {
    expect(show(await findAgendaItem(db, viewer, id, now)).includes("Zyxmotivo")).toBe(true);
  }
  expect(await findAgendaItem(db, barberB, id, now)).toBeNull();
});
