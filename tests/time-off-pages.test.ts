// The screens of the time off and of the hours left outside: the actions and the HTML
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import { updateBarberAction } from "@/app/(default)/equipe/barbeiros/actions";
import {
  createTimeOffAction,
  previewTimeOffAction,
  removeTimeOffAction,
} from "@/app/(default)/equipe/barbeiros/[id]/folgas/actions";
import NewTimeOffPage from "@/app/(default)/equipe/barbeiros/[id]/folgas/nova/page";
import EditBarberPage from "@/app/(default)/equipe/barbeiros/[id]/page";
import AgendaPage from "@/app/(default)/equipe/page";
import { pt } from "@/i18n/pt";
import { book } from "@/server/booking/book";
import { getPool } from "@/server/db/client";
import { updateBarber } from "@/server/staff/barbers";
import {
  db,
  everyDay,
  newBarber,
  newService,
  now,
  phone,
  request,
  sql,
  wipe,
} from "./booking-helpers";
import { createUser, signIn } from "./helpers";

const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/navigation", async (original) => ({
  unstable_rethrow: (await original<typeof import("next/navigation")>()).unstable_rethrow,
  useRouter: () => ({}),
  RedirectType: { replace: "replace" },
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

const day = "2027-01-19"; // Tuesday; the first possible day is 2027-01-18
const whole = { kind: "days", firstDay: day, lastDay: day };
let serviceId = "";
let caio = "";

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now });
  incoming.headers = new Headers();
  await wipe();
  serviceId = await newService();
  caio = await newBarber("Caio");
});
afterAll(async () => {
  vi.useRealTimers();
  await wipe();
  await getPool().end();
});

async function signedIn(role: "admin" | "barber" | "customer") {
  const user = await createUser(role);
  if (role === "barber") await updateBarber(db, user.barberId, { name: "Ana", hours: everyDay() });
  incoming.headers = new Headers({ cookie: (await signIn(user.email)).cookie });
  return user;
}

let phones = 0;
async function booked(time: string, date = day) {
  const input = request({
    serviceId,
    barberId: caio,
    date,
    time,
    customer: { firstName: "Zuleica", lastName: "Quaresma", phone: phone(++phones) },
  });
  expect((await book(db, input, now)).status).toBe("booked");
  const { rows } = await sql("select id from appointment order by created_at desc limit 1");
  return rows[0].id as string;
}

const snapshot = async () =>
  JSON.stringify([
    (await sql("select id, barber_id, starts_at, ends_at from time_off order by 3")).rows,
    (await sql("select id, status from appointment order by 1")).rows,
  ]);

const html = (node: ReactNode) => renderToStaticMarkup(node as never).replaceAll("&amp;", "&");
const barberPage = async (query: Record<string, string> = {}, id = caio) =>
  html(
    await EditBarberPage({
      params: Promise.resolve({ id }),
      searchParams: Promise.resolve(query),
    }),
  );
const agendaPage = async (query: Record<string, string>) =>
  html(createElement("div", null, await AgendaPage({ searchParams: Promise.resolve(query) })));
const newPage = async (id = caio) =>
  html(await NewTimeOffPage({ params: Promise.resolve({ id }) }));

describe("R85: access to the screens and actions of the time off", () => {
  async function withTimeOff() {
    await booked("10:00");
    await sql(
      `insert into time_off (barber_id, starts_at, ends_at)
       values ($1, '2027-02-01 03:00Z', '2027-02-02 03:00Z')`,
      [caio],
    );
    const { rows } = await sql("select id from time_off");
    return rows[0].id as string;
  }
  const attempts = (id: string) => ({
    preview: () => previewTimeOffAction(caio, whole),
    create: () => createTimeOffAction(caio, whole, []),
    remove: () => removeTimeOffAction(caio, id),
    newPage: () => newPage(),
    barberPage: () => barberPage(),
  });

  test("R85: without a session goes to the login, and a barber or customer is denied", async () => {
    const id = await withTimeOff();
    const before = await snapshot();
    for (const [name, attempt] of Object.entries(attempts(id))) {
      await expect(attempt(), name).rejects.toThrow("redirect /equipe/entrar");
    }
    for (const role of ["barber", "customer"] as const) {
      await signedIn(role);
      for (const [name, attempt] of Object.entries(attempts(id))) {
        await expect(attempt(), name).rejects.toThrow("forbidden");
      }
    }
    expect(await snapshot()).toBe(before);
  });

  test("R85: the admin may", async () => {
    await signedIn("admin");
    const id = await withTimeOff();
    expect(await removeTimeOffAction(caio, id)).toEqual({ status: "removed" });
    expect(await newPage()).toContain(pt.timeOff.form.title);
  });

  test("R85: there is no screen of a new time off for a deactivated barber", async () => {
    await signedIn("admin");
    await sql("update barber set active = false where id = $1", [caio]);
    await expect(newPage()).rejects.toThrow(`redirect /equipe/barbeiros/${caio}`);
    expect(await barberPage()).not.toContain("folgas/nova");
  });
});

describe("R88: the check before saving", () => {
  beforeEach(() => signedIn("admin"));

  test("R88: says the period and who would be canceled, with the customer masked", async () => {
    const id = await booked("10:00");
    const answer = await previewTimeOffAction(caio, whole);
    expect(answer).toMatchObject({
      status: "preview",
      period: "Terça, 19 de janeiro de 2027, o dia todo",
      summary: "1 agendamento será cancelado, e o cliente, avisado.",
      submit: "Cadastrar folga e cancelar 1 agendamento",
      appointments: [{ id, when: "Terça, 19 de janeiro de 2027, 10:00", serviceName: "Corte" }],
    });
    expect(JSON.stringify(answer)).not.toMatch(/Quaresma|11900|9000/);
    expect((await sql("select count(*)::int as n from time_off")).rows[0].n).toBe(0);
  });

  test("R88: no appointment, several, and the words of a part of a day", async () => {
    expect(await previewTimeOffAction(caio, whole)).toMatchObject({
      summary: pt.timeOff.form.none,
      submit: "Cadastrar folga",
    });
    await booked("10:00");
    await booked("15:00");
    const part = { kind: "part", day, start: "09:00", end: "18:00" };
    expect(await previewTimeOffAction(caio, part)).toMatchObject({
      period: "Terça, 19 de janeiro de 2027, das 09:00 às 18:00",
      summary: "2 agendamentos serão cancelados, e os clientes, avisados.",
      submit: "Cadastrar folga e cancelar 2 agendamentos",
    });
    const several = { kind: "days", firstDay: day, lastDay: "2027-01-21" };
    expect(await previewTimeOffAction(caio, several)).toMatchObject({
      period: "De terça, 19 de janeiro de 2027 a quinta, 21 de janeiro de 2027",
    });
  });

  test("R86: the errors come in words, and nothing is saved", async () => {
    const early = { kind: "days", firstDay: "2027-01-17", lastDay: "2027-01-17" };
    const expected = {
      status: "invalid",
      errors: { firstDay: "A folga começa a partir de segunda, 18 de janeiro de 2027." },
    };
    expect(await previewTimeOffAction(caio, early)).toEqual(expected);
    expect(await createTimeOffAction(caio, early, [])).toEqual(expected);
    for (const values of [null, "x", 1, { kind: "part", day: 1, start: [], end: {} }]) {
      expect(await createTimeOffAction(caio, values, "x")).toMatchObject({ status: "invalid" });
    }
  });

  test("R88: a new appointment brings the new list; then it saves and goes to the barber", async () => {
    const first = await booked("10:00");
    const changed = await createTimeOffAction(caio, whole, []);
    expect(changed).toMatchObject({ status: "changed", appointments: [{ id: first }] });
    await expect(createTimeOffAction(caio, whole, [first])).rejects.toThrow(
      `redirect /equipe/barbeiros/${caio}?folga=1`,
    );
    expect(await previewTimeOffAction(caio, whole)).toEqual({ status: "overlaps" });
    const page = await barberPage({ folga: "1" });
    expect(page).toContain("Folga cadastrada. 1 agendamento cancelado.");
    expect(page).toContain("Terça, 19 de janeiro de 2027, o dia todo");
    expect(page).toContain(pt.timeOff.remove);
  });

  test("the message of the address is only a number", async () => {
    const page = await barberPage({ folga: "<b>x</b>" });
    expect(page).toContain(pt.timeOff.empty);
    expect(page).not.toContain("Folga cadastrada.");
  });
});

describe("R91: hours saved with appointments left outside", () => {
  const formOf = (end: string) => {
    const data = new FormData();
    data.set("name", "Caio");
    data.set("shifts", "1");
    for (let weekday = 0; weekday < 7; weekday++) {
      data.append(`s0d${weekday}`, "");
      data.append(`s0d${weekday}`, "on");
    }
    data.set("s0start", "09:00");
    data.set("s0end", end);
    data.set("s0break", "");
    return data;
  };
  const save = (end: string) =>
    updateBarberAction(caio, { values: { name: "", shifts: [] }, errors: {} }, formOf(end));

  test("R91: the admin stays and sees them; without any, goes to the list", async () => {
    await signedIn("admin");
    const id = await booked("15:00");
    await expect(save("17:00")).rejects.toThrow(/redirect \/equipe\/barbeiros$/);
    await expect(save("14:00")).rejects.toThrow(`redirect /equipe/barbeiros/${caio}?salvo=`);
    const page = await barberPage({ salvo: "1" });
    expect(page).toContain(
      "Expediente salvo. 1 agendamento ficou fora do novo horário. Ele continua marcado.",
    );
    expect(page).toContain(pt.outsideHours.title);
    expect(page).toContain(`/equipe/agenda/${id}`);
    expect(page).not.toContain("Quaresma");
    // The section stays while there is one, without the message of the saving
    const later = await barberPage();
    expect(later).toContain(pt.outsideHours.title);
    expect(later).not.toContain("Expediente salvo.");
    expect((await sql("select status from appointment")).rows[0].status).toBe("scheduled");
  });
});

describe("R92: the time off in the agenda of the day", () => {
  const insert = (barberId: string, start: string, end: string) =>
    sql(
      `insert into time_off (barber_id, starts_at, ends_at) values ($1,
         $2::timestamp at time zone 'America/Sao_Paulo',
         $3::timestamp at time zone 'America/Sao_Paulo')`,
      [barberId, `${day} ${start}`, `${day} ${end}`],
    );

  test("R92: the admin sees a part of the day, and a whole day in place of the empty one", async () => {
    await signedIn("admin");
    expect(await agendaPage({ dia: day })).not.toContain("Folga");
    await insert(caio, "14:00", "18:00");
    expect(await agendaPage({ dia: day })).toContain("Folga, das 14:00 às 18:00");
    await sql("delete from time_off");
    await insert(caio, "00:00", "23:45");
    await sql("update time_off set ends_at = ends_at + interval '15 minutes'");
    const page = await agendaPage({ dia: day });
    expect(page).toContain("Folga o dia todo");
    expect(page).not.toContain(pt.agenda.empty);
    expect(await agendaPage({ dia: "2027-01-20" })).not.toContain("Folga");
  });

  test("R92: a barber sees their own, and not the one of another", async () => {
    const ana = await signedIn("barber");
    await insert(caio, "14:00", "18:00");
    expect(await agendaPage({ dia: day })).not.toContain("Folga");
    await insert(ana.barberId!, "10:00", "11:00");
    const page = await agendaPage({ dia: day });
    expect(page).toContain("Folga, das 10:00 às 11:00");
    expect(page).not.toContain("14:00 às 18:00");
  });
});
