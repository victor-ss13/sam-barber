import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import AppointmentPage from "@/app/(default)/agendamento/[codigo]/page";
import { bookAction } from "@/app/(default)/agendar/actions";
import { loadStep } from "@/app/(default)/agendar/load-step";
import { addDays, wallClock } from "@/server/booking/calendar";
import { parseCustomer } from "@/server/booking/customer";
import { isLinkCode, newLinkCode } from "@/server/booking/link-code";
import { setServiceActive, updateService } from "@/server/catalog/services";
import { getPool } from "@/server/db/client";
import { setBarberActive, updateBarber } from "@/server/staff/barbers";
import { counts, db, everyDay, newBarber, newService, phone, wipe } from "./booking-helpers";

// Nobody is connected here: the booking reads the cookie (R100)
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers(), // R108: the booking reads where it came from
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not-found");
  },
}));

let serviceId = "";
let barberId = "";
// The action uses the real clock: a day far enough from the 2 hours of R20
const date = addDays(wallClock(new Date()).date, 3);
beforeEach(async () => {
  await wipe();
  serviceId = await newService();
  barberId = await newBarber();
});
afterAll(async () => {
  await wipe();
  await getPool().end();
});

// What the form sends
function form(overrides: Record<string, string> = {}) {
  const data = new FormData();
  const fields = {
    servico: serviceId,
    barbeiro: barberId,
    dia: date,
    hora: "10:00",
    codigo: newLinkCode(),
    preco: "5000",
    duracao: "60",
    aviso: "0",
    firstName: "Pessoa",
    lastName: "Exemplo",
    phone: "(11) 90000-0000",
    email: "",
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

test("booked: summary, simulated messages and another code for the next booking", async () => {
  const data = form({ email: "pessoa@example.com" });
  const answer = await bookAction(data);
  if (answer.status !== "booked") throw new Error(answer.status);
  expect(answer.summary).toMatch(/^Corte com Caio\. .+, às 10:00\. R\$\u00a050$/);
  expect(answer.messages.map((message) => message.title)).toEqual([
    "Mensagem simulada de WhatsApp",
    "Mensagem simulada de e-mail",
  ]);
  expect(answer.messages[0].text.startsWith("Pessoa, seu horário está marcado")).toBe(true);
  expect(isLinkCode(answer.nextCode) && answer.nextCode !== data.get("codigo")).toBe(true);
  // R64: nothing else in the answer changes when it is repeated
  expect(await bookAction(data)).toEqual({ ...answer, nextCode: expect.any(String) });
  expect((await counts()).appointments).toBe(1);
});

test("a form without its fields is refused, and an absent price is not zero", async () => {
  expect(await bookAction(new FormData())).toMatchObject({ status: "confirm_again" });
  await updateService(db, serviceId, { name: "Corte", duration: "60", price: "0" });
  expect(await bookAction(form({ preco: "" }))).toMatchObject({
    status: "confirm_again",
    seen: { priceCents: 0 },
  });
  expect((await counts()).appointments).toBe(0);
});

test("R4, R66 and R67: every field error has its words", async () => {
  const answer = await bookAction(form({ firstName: "", phone: "11988887777", email: "a@b.com" }));
  expect(answer).toEqual({
    status: "invalid",
    errors: {
      firstName: expect.stringContaining("Informe o nome"),
      phone: expect.stringContaining("celular de exemplo"),
      email: expect.stringContaining("@example.com"),
    },
  });
});

test("R28: the third one explains the limit and brings a phone that works", async () => {
  await bookAction(form({ hora: "09:00" }));
  await bookAction(form({ hora: "10:00" }));
  const answer = await bookAction(form({ hora: "11:00" }));
  if (answer.status !== "invalid") throw new Error(answer.status);
  const suggested = /\(11\) 90000-\d{4}/.exec(answer.errors.phone ?? "")?.[0];
  expect(parseCustomer({ firstName: "a", lastName: "b", phone: suggested, email: "" }).ok).toBe(
    true,
  );
});

test("R62: what was lost sends the visitor to the step where it is chosen", async () => {
  const stepOf = async () => {
    const answer = await bookAction(form());
    return answer.status === "choose_again" ? [answer.step, answer.message] : answer.status;
  };
  await setServiceActive(db, serviceId, false);
  expect(await stepOf()).toEqual([1, expect.stringContaining("serviço")]);
  await setServiceActive(db, serviceId, true);
  await setBarberActive(db, barberId, false);
  expect(await stepOf()).toEqual([2, expect.stringContaining("barbeiro")]);
  await setBarberActive(db, barberId, true);
  await updateBarber(db, barberId, { name: "Caio", hours: everyDay([["13:00", "18:00"]]) });
  expect(await stepOf()).toEqual([3, expect.stringContaining("não está mais disponível")]);
  await updateBarber(db, barberId, { name: "Caio", hours: everyDay() });
  await bookAction(form({ phone: phone(1) }));
  expect(await stepOf()).toEqual([3, expect.stringContaining("acabou de ser reservado")]);
});

test("R63 and R64: new values, or a new code, ask for another confirmation", async () => {
  await updateService(db, serviceId, { name: "Corte", duration: "45", price: "55" });
  expect(await bookAction(form())).toMatchObject({
    status: "confirm_again",
    message: expect.stringContaining("45 min"),
    seen: { priceCents: 5500, durationMinutes: 45 },
  });

  const used = form({ preco: "5500", duracao: "45" });
  await bookAction(used);
  used.set("hora", "14:00");
  const answer = await bookAction(used);
  expect(answer).toMatchObject({
    status: "confirm_again",
    message: expect.stringContaining("já foi usada em outro agendamento"),
  });
  expect("code" in answer && isLinkCode(answer.code)).toBe(true);
  expect((await counts()).appointments).toBe(1);
});

test("the last step opens only with a free time, and 'Voltar' opens the step it asks for", async () => {
  const choices = { serviceId, barberId, date, time: "10:00" };
  expect(await loadStep(choices)).toMatchObject({ step: 4, time: "10:00", shortNotice: false });
  expect(await loadStep({ ...choices, back: "3" })).toMatchObject({ step: 3, lostTime: false });
  expect(await loadStep({ ...choices, back: "2" })).toMatchObject({ step: 2, unavailable: false });
  expect(await loadStep({ ...choices, back: "1" })).toMatchObject({ step: 1, unavailable: false });
  await bookAction(form());
  for (const time of ["10:00", "10:30", "23:00", "10:10", "", "x"]) {
    expect(await loadStep({ ...choices, time }), time).toMatchObject({ step: 3, lostTime: true });
  }
  expect(await loadStep({ ...choices, date: undefined })).toMatchObject({ step: 3 });
});

test("the page of the link has no personal data, and every bad code is the same 404", async () => {
  const data = form({ firstName: "Zuleica", lastName: "Quaresma", email: "zu@example.com" });
  await bookAction(data);
  const open = async (codigo: string) =>
    renderToStaticMarkup(
      await AppointmentPage({
        params: Promise.resolve({ codigo }),
        searchParams: Promise.resolve({}),
      }),
    );
  const html = await open(String(data.get("codigo")));
  expect(html).toContain("Agendado");
  const personal = ["Zuleica", "Quaresma", "90000", "zu@", String(data.get("codigo"))];
  expect(personal.some((part) => html.includes(part))).toBe(false);
  for (const code of [newLinkCode(), "abc", ""])
    await expect(open(code)).rejects.toThrow("not-found");
});
