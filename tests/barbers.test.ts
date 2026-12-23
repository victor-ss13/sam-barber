import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { getDb, getPool } from "@/server/db/client";
import { maxNameLength } from "@/server/input";
import {
  createBarber,
  findBarber,
  listBarbers,
  setBarberActive,
  updateBarber,
  type BarberInput,
} from "@/server/staff/barbers";

const db = getDb();
const sql = (text: string, values: unknown[] = []) => getPool().query(text, values);

type Periods = [string, string][];
// The seven days as the form sends them; the days not named are sent empty
const week = (days: Record<number, Periods> = {}) =>
  [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    weekday,
    periods: (days[weekday] ?? []).map(([start, end]) => ({ start, end })),
  }));

const input = (overrides: Partial<BarberInput> = {}): BarberInput => ({
  name: "João",
  hours: week({ 1: [["09:00", "18:00"]] }),
  ...overrides,
});

async function created(overrides: Partial<BarberInput> = {}) {
  const result = await createBarber(db, input(overrides));
  if (result.status !== "created") throw new Error(`not created: ${result.status}`);
  return result.id;
}

const hoursOf = async (id: string, weekday: number) =>
  (await findBarber(db, id))?.hours[weekday].periods;

async function wipe() {
  await sql("delete from working_hours");
  await sql("delete from barber");
}
beforeEach(wipe);
afterAll(async () => {
  await wipe();
  await getPool().end();
});

describe("R52: the weekly hours", () => {
  test("R52: accepts a day with no period, with one and with two", async () => {
    const id = await created({
      hours: week({
        1: [["09:00", "18:00"]],
        2: [
          ["13:00", "23:45"],
          ["00:00", "13:00"],
        ],
      }),
    });

    expect(await hoursOf(id, 0)).toEqual([]);
    expect(await hoursOf(id, 1)).toEqual([{ start: "09:00", end: "18:00" }]);
    // touching periods are fine, and they are kept in the order of the clock
    expect(await hoursOf(id, 2)).toEqual([
      { start: "00:00", end: "13:00" },
      { start: "13:00", end: "23:45" },
    ]);
    expect((await listBarbers(db))[0].days).toEqual([1, 2]);
  });

  test("R52: two empty periods are a day off", async () => {
    const id = await created({
      hours: week({
        3: [
          ["", ""],
          ["", ""],
        ],
      }),
    });
    expect(await hoursOf(id, 3)).toEqual([]);
  });

  const refused: [string, Periods, string][] = [
    ["end before start", [["18:00", "09:00"]], "end_not_after_start"],
    ["end equal to start", [["09:00", "09:00"]], "end_not_after_start"],
    ["09:10", [["09:10", "18:00"]], "invalid_time"],
    ["24:00", [["09:00", "24:00"]], "invalid_time"],
    ["a time that does not exist", [["25:00", "26:00"]], "invalid_time"],
    ["seconds", [["09:00:30", "18:00"]], "invalid_time"],
    ["only the start", [["09:00", ""]], "incomplete"],
    ["only the end", [["", "18:00"]], "incomplete"],
    [
      "overlap",
      [
        ["09:00", "13:00"],
        ["12:45", "18:00"],
      ],
      "overlap",
    ],
    [
      "a third period",
      [
        ["08:00", "09:00"],
        ["10:00", "11:00"],
        ["12:00", "13:00"],
      ],
      "too_many",
    ],
  ];

  test.each(refused)("R52: refuses %s, and writes nothing", async (_name, periods, code) => {
    // Monday is right: one wrong day must keep everything out
    const result = await createBarber(
      db,
      input({ hours: week({ 1: [["09:00", "18:00"]], 4: periods }) }),
    );
    expect(result).toMatchObject({
      status: "invalid",
      errors: { hours: [{ weekday: 4, code }] },
    });
    expect((await sql("select 1 from barber")).rowCount).toBe(0);
    expect((await sql("select 1 from working_hours")).rowCount).toBe(0);
  });

  const malformed: [string, unknown][] = [
    ["nothing", undefined],
    ["null", null],
    ["text", "segunda"],
    ["an empty list", []],
    ["six days", week().slice(1)],
    ["a repeated day", week().map((day) => (day.weekday === 6 ? { ...day, weekday: 1 } : day))],
    ["an invalid day", week().map((day) => (day.weekday === 6 ? { ...day, weekday: 7 } : day))],
    ["a day without periods", week().map(({ weekday }) => ({ weekday }))],
    ["a period without end", week().map((day) => ({ ...day, periods: [{ start: "09:00" }] }))],
  ];

  test.each(malformed)(
    "R52: %s is invalid data on edit, never 'no working hours'",
    async (_name, hours) => {
      const id = await created();
      const result = await updateBarber(db, id, { name: "Outro nome", hours });
      expect(result).toMatchObject({
        status: "invalid",
        errors: { hours: [{ code: "malformed" }] },
      });
      expect(await findBarber(db, id)).toMatchObject({ name: "João" });
      expect(await hoursOf(id, 1)).toEqual([{ start: "09:00", end: "18:00" }]);
    },
  );

  test("R52: an edit with a wrong day changes neither the name nor the hours", async () => {
    const id = await created();
    const result = await updateBarber(db, id, {
      name: "Outro nome",
      hours: week({ 2: [["09:00", "10:00"]], 5: [["09:05", "10:00"]] }),
    });
    expect(result.status).toBe("invalid");
    expect(await findBarber(db, id)).toMatchObject({ name: "João" });
    expect(await hoursOf(id, 1)).toHaveLength(1);
    expect(await hoursOf(id, 2)).toEqual([]);
  });

  test("R52: a failure in the middle of the save keeps the old name and hours", async () => {
    const id = await created();
    await sql(`create function test_fail() returns trigger language plpgsql as
      $$ begin raise exception 'test'; end $$`);
    await sql(`create trigger test_fail before insert on working_hours
      for each row when (new.weekday = 5) execute function test_fail()`);
    try {
      await expect(
        updateBarber(db, id, { name: "Outro", hours: week({ 5: [["09:00", "10:00"]] }) }),
      ).rejects.toThrow("Database failure");
    } finally {
      await sql("drop trigger test_fail on working_hours");
      await sql("drop function test_fail");
    }
    expect(await findBarber(db, id)).toMatchObject({ name: "João" });
    expect(await hoursOf(id, 1)).toHaveLength(1);
  });

  test("R52: two simultaneous edits leave one schedule or the other, never a mix", async () => {
    const id = await created();
    const morning = week(
      Object.fromEntries([1, 2, 3].map((d) => [d, [["08:00", "12:00"]] as Periods])),
    );
    const evening = week(
      Object.fromEntries(
        [3, 4, 5].map((d) => [
          d,
          [
            ["14:00", "18:00"],
            ["19:00", "22:00"],
          ] as Periods,
        ]),
      ),
    );
    // Several rounds: a race does not show up every time
    for (let round = 0; round < 10; round++) {
      const results = await Promise.all([
        updateBarber(db, id, { name: "Manhã", hours: morning }),
        updateBarber(db, id, { name: "Noite", hours: evening }),
      ]);
      expect(results.map((r) => r.status)).toEqual(["updated", "updated"]);
      const found = await findBarber(db, id);
      const expected = found?.name === "Manhã" ? morning : evening;
      expect(found?.hours).toEqual(expected);
    }
  });
});

describe("R53: the name is unique", () => {
  test("R53: another case, spaces and accents, also against a deactivated barber", async () => {
    const id = await created({ name: "Antônio" });
    await setBarberActive(db, id, false);
    for (const name of ["antônio", "ANTÔNIO", "  Antônio ", "Anto\u0302nio"]) {
      expect((await createBarber(db, input({ name }))).status, name).toBe("duplicate_name");
    }
    expect((await createBarber(db, input({ name: "Antonio" }))).status).toBe("created");
  });

  test("R53: two simultaneous creations, only one passes", async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        createBarber(db, input({ name: i % 2 ? "Pedro" : " PEDRO " })),
      ),
    );
    expect(results.filter((r) => r.status === "created")).toHaveLength(1);
    expect(results.filter((r) => r.status === "duplicate_name")).toHaveLength(7);
    expect((await sql("select 1 from working_hours")).rowCount).toBe(1);
  });

  test("R53: editing keeps its own name and refuses the name of another", async () => {
    await created({ name: "Pedro" });
    const id = await created({ name: "Paulo" });
    expect((await updateBarber(db, id, input({ name: "PAULO" }))).status).toBe("updated");
    expect((await updateBarber(db, id, input({ name: "pedro" }))).status).toBe("duplicate_name");
    expect((await findBarber(db, id))?.name).toBe("PAULO");
  });

  test("R53: the name has the same limits of the service name", async () => {
    expect(await createBarber(db, input({ name: "  " }))).toMatchObject({
      errors: { name: "required" },
    });
    expect(await createBarber(db, input({ name: "a".repeat(maxNameLength + 1) }))).toMatchObject({
      errors: { name: "too_long" },
    });
    expect((await createBarber(db, input({ name: "a".repeat(maxNameLength) }))).status).toBe(
      "created",
    );
  });
});

test("R55: deactivating and reactivating keep the record and the hours", async () => {
  const id = await created();
  expect((await setBarberActive(db, id, false)).status).toBe("updated");
  expect(await findBarber(db, id)).toMatchObject({ active: false });
  expect((await setBarberActive(db, id, true)).status).toBe("updated");
  expect(await findBarber(db, id)).toMatchObject({ active: true });
  expect(await hoursOf(id, 1)).toHaveLength(1);
});

test("R55: the register has no way to delete a barber", async () => {
  const register = await import("@/server/staff/barbers");
  expect(Object.keys(register).filter((name) => /delete|remove|destroy/i.test(name))).toEqual([]);
});

test("unknown and malformed ids are not found", async () => {
  for (const id of ["6f9619ff-8b86-d011-b42d-00c04fc964ff", "abc", "' or 1=1 --"]) {
    expect(await findBarber(db, id), id).toBeNull();
    expect((await updateBarber(db, id, input())).status, id).toBe("not_found");
    expect((await setBarberActive(db, id, false)).status, id).toBe("not_found");
  }
});

describe("the database refuses by itself (SQL direct)", () => {
  const insertBarber = async (name: string) =>
    (await sql("insert into barber (name) values ($1::text) returning id", [name])).rows[0].id;
  const insertHours = (id: string, weekday: number, position: number, start: string, end: string) =>
    sql(
      `insert into working_hours (barber_id, weekday, position, starts_at, ends_at)
       values ($1::uuid, $2::int, $3::int, $4::time, $5::time)`,
      [id, weekday, position, start, end],
    );
  const violation = (constraint: string, code = "23514") => ({ code, constraint });

  test("R53: repeated, empty or untrimmed name", async () => {
    await insertBarber("Ação");
    await expect(insertBarber("AÇÃO")).rejects.toMatchObject(
      violation("barber_name_unique", "23505"),
    );
    for (const name of ["", " a", "a ", "\ta"]) {
      await expect(insertBarber(name)).rejects.toMatchObject(
        violation("barber_name_trimmed_check"),
      );
    }
  });

  test("R52: day, position, order and quarter hours", async () => {
    const id = await insertBarber("Banco");
    for (const weekday of [-1, 7]) {
      await expect(insertHours(id, weekday, 1, "09:00", "10:00")).rejects.toMatchObject(
        violation("working_hours_weekday_check"),
      );
    }
    for (const position of [0, 3]) {
      await expect(insertHours(id, 1, position, "09:00", "10:00")).rejects.toMatchObject(
        violation("working_hours_position_check"),
      );
    }
    for (const end of ["09:00", "08:00"]) {
      await expect(insertHours(id, 1, 1, "09:00", end)).rejects.toMatchObject(
        violation("working_hours_order_check"),
      );
    }
    for (const [start, end] of [
      ["09:10", "10:00"],
      ["09:00", "10:05"],
      ["09:00:30", "10:00"],
      ["09:00", "10:00:00.5"],
    ]) {
      await expect(insertHours(id, 1, 1, start, end), `${start}-${end}`).rejects.toMatchObject(
        violation("working_hours_quarter_hour_check"),
      );
    }
    await insertHours(id, 1, 1, "09:00", "10:00");
    await expect(insertHours(id, 1, 1, "14:00", "15:00")).rejects.toMatchObject(
      violation("working_hours_barber_weekday_position_unique", "23505"),
    );
  });

  test("R54 and R55: one user per barber, and no cascade", async () => {
    const userId = (
      await sql(
        `insert into "user" (name, email) values ('x', gen_random_uuid() || '@example.test')
         returning id`,
      )
    ).rows[0].id;
    await sql("insert into barber (name, user_id) values ('Um', $1::uuid)", [userId]);
    await expect(
      sql("insert into barber (name, user_id) values ('Dois', $1::uuid)", [userId]),
    ).rejects.toMatchObject(violation("barber_user_id_unique", "23505"));
    // 23001: restrict_violation
    await expect(sql(`delete from "user" where id = $1::uuid`, [userId])).rejects.toMatchObject({
      constraint: "barber_user_id_user_id_fk",
    });
    const id = await insertBarber("Com horas");
    await insertHours(id, 1, 1, "09:00", "10:00");
    await expect(sql("delete from barber where id = $1::uuid", [id])).rejects.toMatchObject({
      constraint: "working_hours_barber_id_barber_id_fk",
    });
    await wipe();
    await sql(`delete from "user" where id = $1::uuid`, [userId]);
  });
});
