import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import AppointmentPage, { generateMetadata } from "@/app/(default)/agendamento/[codigo]/page";
import { cancelAction } from "@/app/(default)/agendamento/actions";
import { bookAction } from "@/app/(default)/agendar/actions";
import { newLinkCode } from "@/server/booking/link-code";
import { getPool } from "@/server/db/client";
import { counts, newBarber, newService, now, setStatus, wipe } from "./booking-helpers";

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
// The actions read the clock of the system. Only the date is replaced: the database still waits
const at = (time: Date | string) => vi.setSystemTime(time);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(now);
  await wipe();
  serviceId = await newService();
  barberId = await newBarber("Caio", [["00:00", "23:45"]]);
});
afterAll(async () => {
  vi.useRealTimers();
  await wipe();
  await getPool().end();
});

async function booked(hora = "10:15", dia = "2027-01-05", aviso = "0") {
  const codigo = newLinkCode();
  const data = new FormData();
  const fields = { servico: serviceId, barbeiro: barberId, dia, hora, codigo, aviso };
  const customer = {
    firstName: "Zuleica",
    lastName: "Quaresma",
    phone: "(11) 90000-7391",
    email: "",
  };
  for (const [key, value] of Object.entries({
    ...fields,
    ...customer,
    preco: "5000",
    duracao: "60",
  })) {
    data.set(key, value);
  }
  const answer = await bookAction(data);
  if (answer.status !== "booked") throw new Error(answer.status);
  return { codigo, answer };
}
const props = (codigo: string) => ({
  params: Promise.resolve({ codigo }),
  searchParams: Promise.resolve({}),
});
const open = async (codigo: string) => renderToStaticMarkup(await AppointmentPage(props(codigo)));
const cancel = async (codigo: string) => {
  const answer = await cancelAction(codigo);
  if (answer.status !== "answered") throw new Error(answer.status);
  return answer;
};

test("R6: in time, the page has the deadline and the button; opening never cancels (R68)", async () => {
  const { codigo } = await booked();
  for (let visit = 0; visit < 3; visit++) {
    const html = await open(codigo);
    expect(html).toContain("Você pode cancelar até 08:15 do mesmo dia.");
    expect(html).toContain("Cancelar agendamento</button>");
    expect(html).toContain("Corte com Caio, terça, 5 de janeiro, às 10:15.");
  }
  expect(await counts()).toEqual({ appointments: 1, events: 1, notices: 1 });
});

test("R6 and R29: a deadline on the day before says which day", async () => {
  const { codigo, answer } = await booked("01:00");
  const text = "Você pode cancelar até 23:00 de segunda, 4 de janeiro.";
  expect(answer.cancelText).toBe(text);
  expect(await open(codigo)).toContain(text);
  at("2027-01-05T02:30:00Z"); // 23:30 of Monday: the deadline was today
  expect(await open(codigo)).toContain("terminou às 23:00. Fale");
  at("2027-01-05T03:30:00Z"); // 00:30 of Tuesday
  expect(await open(codigo)).toContain("terminou às 23:00 de segunda, 4 de janeiro. Fale");
});

test("R21 and R71: too late, there is no button, and the phone is only text", async () => {
  const { codigo } = await booked();
  at("2027-01-05T11:15:01Z");
  const html = await open(codigo);
  expect(html).toContain(
    "O prazo para cancelar pelo site terminou às 08:15. Fale com a barbearia.",
  );
  expect(html).toContain("(11) 90000-0001");
  expect(html).toContain("Número de exemplo.");
  expect(/<button|<dialog|tel:/.test(html)).toBe(false);
});

test("the answer of the cancellation is the new screen, without another visit", async () => {
  const { codigo } = await booked();
  const first = await cancel(codigo);
  expect(first).toMatchObject({
    message: "Horário cancelado.",
    view: { statusLabel: "Cancelado", below: { kind: "book_again" } },
  });
  expect(await cancel(codigo)).toEqual(first);
  // Whoever opens the link later sees the state and the button, without the message
  const html = await open(codigo);
  expect(html).toContain("Agendar outro horário");
  expect(html).not.toContain("Horário cancelado.");
  expect(html).not.toContain("A barbearia cancelou");
});

test("R69: the page was open and the deadline passed", async () => {
  const { codigo } = await booked();
  at("2027-01-05T11:15:01Z");
  const answer = await cancel(codigo);
  expect(answer.message).toBeUndefined();
  expect(answer.view).toMatchObject({ status: "scheduled", below: { kind: "too_late" } });
});

test("section 4: the other states show only what is true", async () => {
  const { codigo } = await booked();
  for (const [status, label, below] of [
    ["completed", "Concluído", null],
    ["no_show", "Falta", null],
    ["canceled_by_shop", "Cancelado", { kind: "book_again" }],
  ] as const) {
    await setStatus(status);
    const answer = await cancel(codigo);
    expect(answer.message, status).toBeUndefined();
    expect(answer.view).toMatchObject({ statusLabel: label, below });
    const html = await open(codigo);
    expect(/<dialog|prazo|cancelar até/.test(html), status).toBe(false);
  }
});

test("R20: with less than 2 hours, the confirmation does not speak of canceling", async () => {
  const inTime = (await booked()).answer;
  expect(inTime.cancelText).toBe("Você pode cancelar até 08:15 do mesmo dia.");
  expect(inTime.messages[0].text).toMatch(/Para ver ou cancelar, use o link\.$/);
  const short = (await booked("13:30", "2027-01-04", "1")).answer;
  expect(short.cancelText).toBeNull();
  expect(/cancel/i.test(short.summary + short.messages[0].text)).toBe(false);
});

test("wrong codes have one answer, and the title says what the page is", async () => {
  const { codigo } = await booked();
  expect((await generateMetadata(props(codigo))).title).toBe("Seu agendamento: SAM Barber");
  for (const bad of [newLinkCode(), "abc", "", null as never, {} as never]) {
    expect(await cancelAction(bad)).toEqual({ status: "not_found" });
  }
  for (const bad of [newLinkCode(), "abc"]) {
    await expect(open(bad)).rejects.toThrow("not-found");
    expect((await generateMetadata(props(bad))).title).toMatch(/não encontrado/);
  }
});

test("no personal data in the page nor in the answer", async () => {
  const { codigo } = await booked();
  const seen = [await open(codigo), JSON.stringify(await cancel(codigo)), await open(codigo)];
  const personal = ["Zuleica", "Quaresma", "7391", codigo];
  expect(personal.some((part) => seen.join("").includes(part))).toBe(false);
});
