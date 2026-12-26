// The actions of the agenda as the browser calls them: who gets in, and what comes back
import { randomUUID } from "node:crypto";
import { inspect } from "node:util";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import AppointmentPage from "@/app/(default)/agendamento/[codigo]/page";
import {
  cancelAction,
  completeAction,
  correctAction,
  noShowAction,
} from "@/app/(default)/equipe/agenda/actions";
import { book } from "@/server/booking/book";
import { hashLinkCode } from "@/server/booking/link-code";
import { getPool } from "@/server/db/client";
import {
  db,
  newBarber,
  newService,
  now,
  phone,
  request,
  setStatus,
  sql,
  wipe,
} from "./booking-helpers";
import { createUser, signIn } from "./helpers";

const incoming = vi.hoisted(() => ({ headers: new Headers() }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ refresh }));
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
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

const reason = "Zyxmotivo";
const during = new Date("2027-01-05T13:30:00Z");
const actions = {
  cancel: (id: string) => cancelAction(id, reason),
  complete: (id: string) => completeAction(id),
  noShow: (id: string) => noShowAction(id),
  correct: (id: string) => correctAction(id, "no_show"),
};
type Action = keyof typeof actions;
const names = Object.keys(actions) as Action[];

let serviceId = "";
// Only the date is replaced: the database still waits. Each test signs in at "now"
const at = (time: Date) => vi.setSystemTime(time);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now });
  incoming.headers = new Headers();
  await wipe();
  serviceId = await newService();
});
afterAll(async () => {
  vi.useRealTimers();
  await wipe();
  await getPool().end();
});

async function signedIn(role: "admin" | "barber" | "customer") {
  const user = await createUser(role);
  incoming.headers = new Headers({ cookie: (await signIn(user.email)).cookie });
  return user;
}
async function booked(barberId: string) {
  const input = request({
    serviceId,
    barberId,
    customer: {
      firstName: "Pessoa Segundonome",
      lastName: "Zyxsobrenome",
      phone: phone(8642),
      email: "zyxcorreio@example.com",
    },
  });
  const result = await book(db, input, now);
  if (result.status !== "booked") throw new Error(result.status);
  const { rows } = await sql("select id from appointment where cancel_token_hash = $1", [
    hashLinkCode(input.code),
  ]);
  return { id: rows[0].id as string, code: input.code };
}
// A barber without working hours cannot be booked
const withHours = (barberId: string) =>
  sql(
    `insert into working_hours (barber_id, weekday, position, starts_at, ends_at)
     select $1, d, 1, '09:00', '18:00' from generate_series(0, 6) as d`,
    [barberId],
  );
const stored = async () =>
  inspect(
    [
      (await sql("select * from appointment order by id")).rows,
      (await sql("select * from appointment_event order by id")).rows,
      (await sql("select * from notification order by id")).rows,
    ],
    { depth: null },
  );

describe("R9, R44, R54 and R55: who gets in", () => {
  const people: [string, () => Promise<unknown>, string][] = [
    ["an anonymous visitor", async () => {}, "redirect /equipe/entrar"],
    ["a customer", () => signedIn("customer"), "forbidden"],
  ];
  const blocked: [string, string, string][] = [
    [
      "a barber with a provisional password",
      'update "user" set must_change_password = true where id = $1',
      "redirect /equipe/senha",
    ],
    ["a deactivated barber", "update barber set active = false where user_id = $1", "forbidden"],
    [
      "a barber user without a barber record",
      "update barber set user_id = null where user_id = $1",
      "forbidden",
    ],
  ];

  async function everyActionFails(id: string, answer: string) {
    for (const from of ["scheduled", "completed"]) {
      await setStatus(from);
      const before = await stored();
      for (const name of names) {
        at(during);
        await expect(actions[name](id), `${name}, ${from}`).rejects.toThrow(answer);
      }
      expect((await stored()) === before).toBe(true);
    }
  }

  test.each(people)("%s does not", async (_who, enter, answer) => {
    const { id } = await booked(await newBarber());
    await enter();
    await everyActionFails(id, answer);
  });

  test.each(blocked)("%s does not, not even in the own agenda", async (_who, change, answer) => {
    const user = await signedIn("barber");
    await withHours(user.barberId);
    const { id } = await booked(user.barberId);
    await sql(change, [user.id]);
    await everyActionFails(id, answer);
  });

  test("R35: the barber is refused in the correction, with 403", async () => {
    const { barberId } = await signedIn("barber");
    await withHours(barberId);
    const { id } = await booked(barberId);
    await setStatus("completed");
    const before = await stored();
    for (const target of [id, randomUUID(), "x"]) {
      await expect(correctAction(target, "no_show")).rejects.toThrow("forbidden");
    }
    expect((await stored()) === before).toBe(true);
  });
});

test("R15 and R75: the barber acts on the own agenda, and has one answer for the rest", async () => {
  const user = await signedIn("barber");
  await withHours(user.barberId);
  const mine = await booked(user.barberId);
  await sql("update appointment set customer_phone = $1", [phone(1)]);
  const other = await newBarber("Beto");
  const theirs = await booked(other);
  // Names of barbers and roles sent by the browser change nothing
  incoming.headers.set("x-barbeiro", other);
  incoming.headers.set("referer", `http://localhost:3000/equipe?barbeiro=${other}`);
  at(during);
  const before = await stored();
  for (const name of ["cancel", "complete", "noShow"] as const) {
    for (const id of [theirs.id, randomUUID(), "x", null as never, {} as never]) {
      expect(await actions[name](id), name).toEqual({ status: "not_found" });
    }
  }
  expect((await stored()) === before).toBe(true);

  expect(await completeAction(mine.id)).toEqual({ status: "done" });
  expect(await noShowAction(mine.id)).toEqual({ status: "state_changed" });
  const { rows } = await sql(
    "select actor, user_id, to_status from appointment_event where from_status is not null",
  );
  expect(rows).toEqual([{ actor: "barber", user_id: user.id, to_status: "completed" }]);
});

test("the admin completes, corrects and gets each answer", async () => {
  const user = await signedIn("admin");
  const { id } = await booked(await newBarber());
  expect(await completeAction(id)).toEqual({ status: "too_early" }); // R79
  at(during);
  expect(await completeAction(id)).toEqual({ status: "done" });
  expect(await correctAction(id, "no_show")).toEqual({ status: "done" });
  expect(await correctAction(id, "scheduled" as never)).toEqual({ status: "not_found" });
  expect(await cancelAction(id, reason)).toEqual({ status: "state_changed" });
  const { rows } = await sql(
    `select distinct actor, user_id from appointment_event where from_status is not null`,
  );
  expect(rows).toEqual([{ actor: "admin", user_id: user.id }]);
});

test("R13, R18 and R32: the simulated message, without the reason and without the link", async () => {
  await signedIn("admin");
  const { id, code } = await booked(await newBarber("Caio"));
  expect(await cancelAction(id, " ")).toEqual({ status: "invalid", error: "required" });
  const answer = await cancelAction(id, reason);
  const text =
    "Pessoa, a barbearia precisou cancelar seu horário: Corte com Caio, terça, 5 de janeiro, às 10:00. Para remarcar, agende outro horário pelo site.";
  expect(answer).toEqual({
    status: "done",
    messages: [
      { channel: "whatsapp", text },
      { channel: "email", text },
    ],
  });
  expect(await cancelAction(id, "Outro")).toEqual(answer); // R80

  const page = renderToStaticMarkup(
    await AppointmentPage({
      params: Promise.resolve({ codigo: code }),
      searchParams: Promise.resolve({}),
    }),
  );
  expect(page).toContain("Cancelado");
  expect(page).toContain("A barbearia cancelou este horário.");
  expect(page).toContain("Agendar outro horário");
  const seen = JSON.stringify(answer) + page;
  const personal = [reason, "Segundonome", "Zyxsobrenome", "8642", "zyxcorreio", code];
  expect(personal.filter((part) => seen.includes(part))).toEqual([]);
});

test("the page is read again after every answer, except an invalid reason", async () => {
  await signedIn("admin");
  const { id } = await booked(await newBarber());
  const reads = async (send: () => Promise<{ status: string }>) => {
    refresh.mockClear();
    return [(await send()).status, refresh.mock.calls.length];
  };
  expect(await reads(() => cancelAction(id, " "))).toEqual(["invalid", 0]);
  expect(await reads(() => completeAction(id))).toEqual(["too_early", 1]);
  expect(await reads(() => correctAction(id, "no_show"))).toEqual(["state_changed", 1]);
  expect(await reads(() => noShowAction(randomUUID()))).toEqual(["not_found", 1]);
  expect(await reads(() => cancelAction(randomUUID(), reason))).toEqual(["not_found", 1]);
  expect(await reads(() => cancelAction(id, reason))).toEqual(["done", 1]);
  expect(await reads(() => cancelAction(id, reason))).toEqual(["done", 1]);
  expect(await reads(() => completeAction(id))).toEqual(["state_changed", 1]);
});
