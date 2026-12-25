import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import {
  changeEmailAction,
  createAccessAction,
  createBarberAction,
  newPasswordAction,
  setBarberActiveAction,
  updateBarberAction,
} from "@/app/(default)/equipe/barbeiros/actions";
import {
  blankShift,
  dayField,
  shiftCount,
  shiftField,
  weekdays,
  type BarberFormState,
} from "@/app/(default)/equipe/barbeiros/form-state";
import EditBarberPage from "@/app/(default)/equipe/barbeiros/[id]/page";
import BarbersPage from "@/app/(default)/equipe/barbeiros/page";
import { getDb, getPool } from "@/server/db/client";
import { findBarber } from "@/server/staff/barbers";
import type { Weekday } from "@/server/staff/schedule";
import type { Shift } from "@/server/staff/shifts";
import { createUser, signIn } from "./helpers";

const request = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => request.headers }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({}), // the "Sair" button of the header
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
  forbidden: () => {
    throw new Error("forbidden");
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));

const sql = (text: string, values: unknown[] = []) => getPool().query(text, values);
const empty: BarberFormState = { values: { name: "", shifts: [blankShift] }, errors: {} };

// What the browser sends: a hidden field for each checkbox, and the times of the break only when
// there is one
function form(name: string, shifts: Shift[] = [blankShift]) {
  const data = new FormData();
  data.set("name", name);
  data.set(shiftCount, String(shifts.length));
  shifts.forEach((shift, index) => {
    for (const weekday of weekdays) {
      data.append(dayField(index, weekday), "");
      if (shift.days.includes(weekday)) data.append(dayField(index, weekday), "on");
    }
    data.set(shiftField(index, "start"), shift.start);
    data.set(shiftField(index, "end"), shift.end);
    data.append(shiftField(index, "break"), "");
    if (shift.break) {
      data.append(shiftField(index, "break"), "on");
      data.set(shiftField(index, "breakStart"), shift.break.start);
      data.set(shiftField(index, "breakEnd"), shift.break.end);
    }
  });
  return data;
}
const weekWithBreak: Shift = {
  days: [1, 2, 3, 4, 5],
  start: "09:00",
  end: "18:00",
  break: { start: "12:00", end: "13:00" },
};
const saturday: Shift = { days: [6], start: "09:00", end: "14:00", break: null };
const week = [weekWithBreak, saturday];
const storedWeek = ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).map((weekday) => ({
  weekday,
  periods:
    weekday === 0
      ? []
      : weekday === 6
        ? [{ start: "09:00", end: "14:00" }]
        : [
            { start: "09:00", end: "12:00" },
            { start: "13:00", end: "18:00" },
          ],
}));
const withEmail = (email: string) => {
  const data = new FormData();
  data.set("email", email);
  return data;
};
const anEmail = () => `action-${randomUUID()}@example.test`;

async function signInAs(role: "admin" | "barber" | "customer") {
  const user = await createUser(role);
  const { cookie } = await signIn(user.email);
  request.headers = new Headers({ cookie });
  return user;
}

// Everything an action could change
const snapshot = async () => ({
  barbers: (await sql("select id, name, active, user_id from barber order by id")).rows,
  hours: (await sql("select barber_id, weekday, starts_at from working_hours order by 1,2,3")).rows,
  users: (await sql(`select id, email, must_change_password from "user" order by id`)).rows,
  accounts: (await sql("select user_id, password from account order by 1")).rows,
});

let plain = ""; // a barber without access
let linked = ""; // a barber with access

async function wipe() {
  await sql("delete from working_hours");
  await sql("delete from barber");
  await sql(`delete from "user"`);
}

beforeEach(async () => {
  await wipe();
  const insert = async (name: string) =>
    (await sql("insert into barber (name) values ($1::text) returning id", [name])).rows[0].id;
  plain = await insert("Sem acesso");
  linked = await insert("Com acesso");
  await signInAs("admin");
  await createAccessAction(linked, withEmail(anEmail()));
  request.headers = new Headers();
});
afterAll(async () => {
  await wipe();
  await getPool().end();
});

const attempts = {
  createBarber: () => createBarberAction(empty, form("Novo", week)),
  updateBarber: () => updateBarberAction(plain, empty, form("Alterado", week)),
  deactivate: () => setBarberActiveAction(linked, false),
  createAccess: () => createAccessAction(plain, withEmail(anEmail())),
  changeEmail: () => changeEmailAction(linked, withEmail(anEmail())),
  newPassword: () => newPasswordAction(linked),
};
const names = Object.keys(attempts) as (keyof typeof attempts)[];

describe("access: every new Server Action is only of the admin, and writes nothing", () => {
  test.each(names)("%s without a session goes to the login", async (name) => {
    const before = await snapshot();
    await expect(attempts[name]()).rejects.toThrow("redirect /equipe/entrar");
    expect((await snapshot()).barbers).toEqual(before.barbers);
    expect(JSON.stringify(await snapshot()) === JSON.stringify(before)).toBe(true);
  });

  test.each(["barber", "customer"] as const)("R44: a %s is denied", async (role) => {
    await signInAs(role);
    const before = JSON.stringify(await snapshot());
    for (const name of names) {
      await expect(attempts[name](), name).rejects.toThrow("forbidden");
      expect(JSON.stringify(await snapshot()) === before, name).toBe(true);
    }
  });

  test("R54: a barber with a provisional password is sent to change it", async () => {
    const user = await signInAs("barber");
    await sql(`update "user" set must_change_password = true where id = $1`, [user.id]);
    const before = JSON.stringify(await snapshot());
    for (const name of names) {
      await expect(attempts[name](), name).rejects.toThrow("redirect /equipe/senha");
    }
    for (const page of [BarbersPage, () => EditBarberPage({ params: params(plain) })]) {
      await expect(page()).rejects.toThrow("redirect /equipe/senha");
    }
    expect(JSON.stringify(await snapshot()) === before).toBe(true);
  });
});

const params = (id: string) => Promise.resolve({ id });
const editPage = async (id: string) =>
  renderToStaticMarkup(await EditBarberPage({ params: params(id) }));

describe("the admin", () => {
  beforeEach(() => signInAs("admin"));

  test("R52: Monday to Friday with a break and Saturday without one", async () => {
    await expect(createBarberAction(empty, form("Novo", week))).rejects.toThrow(
      "redirect /equipe/barbeiros",
    );
    const { rows } = await sql("select id from barber where name = 'Novo'");
    expect((await findBarber(getDb(), rows[0].id))?.hours).toEqual(storedWeek);
  });

  test("R52: a barber without any day is accepted", async () => {
    await expect(createBarberAction(empty, form("Novo"))).rejects.toThrow("redirect");
    const { rows } = await sql("select id from barber where name = 'Novo'");
    const saved = await findBarber(getDb(), rows[0].id);
    expect(saved?.hours.flatMap(({ periods }) => periods)).toEqual([]);
  });

  test("errors come back with what was typed", async () => {
    const wrong = [{ ...weekWithBreak, end: "" }, saturday];
    const state = await updateBarberAction(plain, empty, form("com acesso", wrong));
    expect(state).toEqual({
      values: { name: "com acesso", shifts: wrong },
      errors: { name: undefined, shifts: [{ shift: 0, field: "end", code: "incomplete" }] },
    });
    const both = await updateBarberAction(plain, empty, form(" ", wrong));
    expect(both.errors).toMatchObject({ name: "required", shifts: [{ field: "end" }] });
    const duplicate = await updateBarberAction(plain, empty, form("com acesso", week));
    expect(duplicate).toEqual({
      values: { name: "com acesso", shifts: week },
      errors: { name: "duplicate" },
    });
  });

  test("R52: a request without any one of its fields is refused, and erases nothing", async () => {
    await expect(updateBarberAction(plain, empty, form("Sem acesso", week))).rejects.toThrow(
      "redirect",
    );
    const fields = [...new Set(form("Outro", week).keys())].filter((field) => field !== "name");
    expect(fields).toHaveLength(1 + 2 * (7 + 3) + 2);
    const requests = fields.map((field) => {
      const data = form("Outro", week);
      data.delete(field);
      return data;
    });
    const onlyName = new FormData();
    onlyName.set("name", "Outro");
    requests.push(onlyName);
    for (const count of ["0", "8", "3", "-1", "1.5", "x", "", "1e9"]) {
      const data = form("Outro", week);
      data.set(shiftCount, count);
      requests.push(data);
    }

    for (const data of requests) {
      const state = await updateBarberAction(plain, empty, data);
      expect(state.errors.shifts).toEqual([{ shift: null, field: null, code: "malformed" }]);
    }
    expect(await findBarber(getDb(), plain)).toMatchObject({
      name: "Sem acesso",
      hours: storedWeek,
    });
  });

  test("R52: the edition opens with the shifts of what is stored", async () => {
    await expect(updateBarberAction(plain, empty, form("Sem acesso", week))).rejects.toThrow(
      "redirect",
    );
    const html = await editPage(plain);
    expect(html).toContain("Jornada 2");
    expect(html).not.toContain("Jornada 3");
    expect(html).toContain("Não atende: domingo.");
    expect(html.match(/value="(\d\d:\d\d)"/g)).toEqual(
      ["09:00", "18:00", "12:00", "13:00", "09:00", "14:00"].map((time) => `value="${time}"`),
    );
  });

  test("R54: the password is only in the answer of the action, never in the page", async () => {
    const email = anEmail();
    // It answers, without redirecting: nothing of it goes to an address
    const created = await createAccessAction(plain, withEmail(email));
    expect(created.password).toHaveLength(16);

    // The page rendered again, as on a reload or a return to it
    const html = await editPage(plain);
    expect(html).toContain(email);
    expect(html.includes(created.password!)).toBe(false);

    const again = await newPasswordAction(plain);
    expect(again.password).toHaveLength(16);
    expect(again.password === created.password).toBe(false);
    expect((await editPage(plain)).includes(again.password!)).toBe(false);
  });

  test("R54: e-mail errors and a stale screen", async () => {
    expect(await createAccessAction(plain, withEmail("x"))).toEqual({
      email: "x",
      error: "invalid",
    });
    expect(await createAccessAction(linked, withEmail(anEmail()))).toEqual({ error: "stale" });
    expect(await newPasswordAction(plain)).toEqual({ error: "stale" });
    const taken = (await findBarber(getDb(), linked))!.email!;
    expect((await createAccessAction(plain, withEmail(taken))).error).toBe("taken");
    expect(await changeEmailAction(linked, withEmail(anEmail()))).toEqual({ done: "email" });
  });

  test("R55: a deactivated barber shows the warning, and may still get access", async () => {
    await expect(setBarberActiveAction(plain, false)).rejects.toThrow("redirect");
    expect(await editPage(plain)).toContain("só consegue entrar depois de reativado");
    expect((await createAccessAction(plain, withEmail(anEmail()))).password).toBeDefined();
    expect(await editPage(plain)).toContain("só consegue entrar depois de reativado");
  });

  test("R27: a refused deactivation answers with the reason, and changes nothing", async () => {
    const service = await sql(
      "insert into service (name, duration_minutes, price_cents) values ('R27', 30, 0) returning id",
    );
    await sql(
      `insert into appointment (barber_id, service_id, service_name, price_cents, starts_at,
         ends_at, customer_first_name, customer_last_name, customer_phone, cancel_token_hash)
       select $1, $2, 'R27', 0, day, day + interval '30 minutes', 'Pessoa', 'Exemplo',
         '11900000000', repeat('a', 64)
       from (select date_trunc('day', now()) + interval '2 days' as day) d`,
      [plain, service.rows[0].id],
    );
    try {
      expect(await setBarberActiveAction(plain, false)).toEqual({ error: "has_appointments" });
      expect((await findBarber(getDb(), plain))?.active).toBe(true);
    } finally {
      await sql("delete from appointment");
      await sql("delete from service where name = 'R27'");
    }
  });

  test("the list does not show the e-mail", async () => {
    const email = (await findBarber(getDb(), linked))!.email!;
    const html = renderToStaticMarkup(await BarbersPage());
    expect(html).toContain("Senha provisória");
    expect(html).toContain("Sem acesso");
    expect(html.includes(email)).toBe(false);
  });

  test("an unknown id is not found", async () => {
    await expect(newPasswordAction(randomUUID())).rejects.toThrow("not-found");
    await expect(setBarberActiveAction("abc", false)).rejects.toThrow("not-found");
  });
});
