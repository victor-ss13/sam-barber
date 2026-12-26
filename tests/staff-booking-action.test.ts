// The action of the staff as the browser calls it: who gets in, and what comes back
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import { staffBookAction } from "@/app/(default)/equipe/agenda/novo/actions";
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
  sql,
  wipe,
} from "./booking-helpers";
import { createUser, signIn } from "./helpers";

const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
  forbidden: () => {
    throw new Error("forbidden");
  },
}));

let serviceId = "";
let caio = "";
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now });
  incoming.headers = new Headers();
  await wipe();
  serviceId = await newService();
  caio = await newBarber();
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

const personal = {
  firstName: "Zuleica Segunda",
  lastName: "Quaresma",
  phone: "(11) 90000-7391",
  email: "zuleica@example.com",
};
function form(overrides: Record<string, string> = {}) {
  const data = new FormData();
  const fields = {
    servico: serviceId,
    barbeiro: caio,
    dia: "2027-01-05",
    hora: "10:00",
    preco: "5000",
    duracao: "60",
    aviso: "0",
    ...personal,
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}
const barbersBooked = async () =>
  (await sql("select barber_id from appointment")).rows.map((row) => row.barber_id);

describe("R9, R44, R54 and R55: who gets in", () => {
  test.each([
    ["an anonymous visitor", async () => {}, "redirect /equipe/entrar"],
    ["a customer", () => signedIn("customer"), "forbidden"],
  ] as [string, () => Promise<unknown>, string][])("%s does not", async (_who, enter, answer) => {
    await enter();
    await expect(staffBookAction(form())).rejects.toThrow(answer);
    expect(await barbersBooked()).toEqual([]);
  });

  test.each([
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
  ])("%s does not", async (_who, change, answer) => {
    const user = await signedIn("barber");
    await sql(change, [user.id]);
    for (const barbeiro of [user.barberId, caio]) {
      await expect(staffBookAction(form({ barbeiro }))).rejects.toThrow(answer);
    }
    expect(await barbersBooked()).toEqual([]);
  });
});

test("R15 and R81: the barber sent in the body changes nothing for a barber", async () => {
  const user = await signedIn("barber");
  for (const [n, barbeiro] of [caio, randomUUID(), "x", ""].entries()) {
    const answer = await staffBookAction(form({ barbeiro, hora: `1${n}:00` }));
    if (answer.status !== "booked") throw new Error(answer.status);
    expect(answer.summary).toMatch(/^Corte com Ana\./);
    // the address of the own agenda, without the id that was sent
    expect(answer.agendaHref).toBe("/equipe?dia=2027-01-05");
  }
  expect(await barbersBooked()).toEqual(Array(4).fill(user.barberId));
  const { rows } = await sql("select distinct actor, user_id from appointment_event");
  expect(rows).toEqual([{ actor: "barber", user_id: user.id }]);
});

test("R13, R14, R32 and R83: what the admin gets, without the link and the full data", async () => {
  await signedIn("admin");
  const answer = await staffBookAction(form());
  const text =
    "Zuleica Segunda, seu horário está marcado: Corte com Caio, terça, 5 de janeiro, às 10:00. Para ver ou cancelar, use o link.";
  expect(answer).toEqual({
    status: "booked",
    summary: "Corte com Caio. Terça, 5 de janeiro, às 10:00. R$\u00a050",
    messages: [
      { title: "Mensagem simulada de WhatsApp", text },
      { title: "Mensagem simulada de e-mail", text },
    ],
    agendaHref: `/equipe?dia=2027-01-05&barbeiro=${caio}`,
  });
  expect(await staffBookAction(form())).toEqual(answer); // R64
  expect(await counts()).toEqual({ appointments: 1, events: 1, notices: 2 });
  const { rows } = await sql("select cancel_token_hash as hash from appointment");
  const shown = JSON.stringify(answer);
  expect([rows[0].hash, "Quaresma", "7391", "zuleica@"].some((part) => shown.includes(part))).toBe(
    false,
  );
  expect(/[A-Za-z0-9_-]{43}/.test(shown)).toBe(false); // the shape of a code
});

test("each refusal has its step and the words of the staff", async () => {
  await signedIn("admin");
  const answerTo = async (overrides?: Record<string, string>) => {
    const answer = await staffBookAction(form(overrides));
    return "step" in answer ? [answer.step, answer.message] : [answer.status, answer];
  };
  const kept = expect.stringContaining("Os dados do cliente continuam salvos.");
  await setServiceActive(db, serviceId, false);
  expect(await answerTo()).toEqual([1, kept]);
  await setServiceActive(db, serviceId, true);
  await setBarberActive(db, caio, false);
  expect(await answerTo()).toEqual([2, kept]);
  await setBarberActive(db, caio, true);
  expect(await answerTo({ hora: "20:00" })).toEqual([3, kept]);
  await staffBookAction(form({ phone: phone(1) }));
  expect(await answerTo()).toEqual([3, expect.stringContaining("acabou de ser reservado")]);

  expect(await staffBookAction(form({ hora: "14:00", lastName: "" }))).toEqual({
    status: "invalid",
    errors: { lastName: "Informe o sobrenome." },
  });
  await updateService(db, serviceId, { name: "Corte", duration: "45", price: "55" });
  expect(await staffBookAction(form({ hora: "14:00" }))).toMatchObject({
    status: "confirm_again",
    message: expect.stringContaining("Se o cliente estiver de acordo"),
    seen: { priceCents: 5500, durationMinutes: 45 },
  });
  vi.setSystemTime(new Date("2027-01-05T16:00:00Z"));
  const late = { hora: "14:00", preco: "5500", duracao: "45" };
  expect(await staffBookAction(form(late))).toMatchObject({
    status: "confirm_again",
    message: expect.stringContaining("avise o cliente"),
    shortNotice: true,
  });
  expect((await counts()).appointments).toBe(1);
  expect(await staffBookAction(new FormData())).toMatchObject({ status: "choose_again", step: 1 });
});

test("a barber without working hours is told to talk to the admin", async () => {
  const user = await signedIn("barber");
  await updateBarber(db, user.barberId, { name: "Ana", hours: everyDay([]) });
  expect(await staffBookAction(form())).toEqual({
    status: "choose_again",
    step: 3,
    message: "Seu expediente ainda não foi cadastrado. Fale com o admin.",
  });
});
