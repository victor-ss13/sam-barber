// The screens of the customer who enters with a code: the actions, the cookie and the HTML
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import { requestCodeAction, verifyCodeAction } from "@/app/(default)/entrar/actions";
import EntryPage from "@/app/(default)/entrar/page";
import MyAppointmentPage from "@/app/(default)/meus-horarios/[id]/page";
import { cancelMineAction, signOutCustomerAction } from "@/app/(default)/meus-horarios/actions";
import MyAppointmentsPage from "@/app/(default)/meus-horarios/page";
import AgendaPage from "@/app/(default)/equipe/page";
import Home from "@/app/(default)/page";
import { pt } from "@/i18n/pt";
import { book } from "@/server/booking/book";
import { getPool } from "@/server/db/client";
import { db, newBarber, newService, now, request, sql, wipe } from "./booking-helpers";
import { createUser, signIn } from "./helpers";

// R105: codes are only asked for with the demo on
process.env.DEMO_MODE = "on";

const incoming = vi.hoisted(() => ({
  headers: new Headers(),
  cookies: new Map<string, string>(),
  set: [] as { name: string; value: string; options: Record<string, unknown> }[],
}));
vi.mock("next/headers", () => ({
  headers: async () => incoming.headers,
  cookies: async () => ({
    get: (name: string) =>
      incoming.cookies.has(name) ? { name, value: incoming.cookies.get(name)! } : undefined,
    set: (name: string, value: string, options: Record<string, unknown>) => {
      incoming.cookies.set(name, value);
      incoming.set.push({ name, value, options });
    },
    delete: (name: string) => void incoming.cookies.delete(name),
  }),
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ refresh: () => {} }));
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

const cookie = "sam_barber_access";
const mine = "11900001111";
const theirs = "11900002222";
let serviceId = "";
let caio = "";

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now });
  incoming.headers = new Headers();
  incoming.cookies.clear();
  incoming.set.length = 0;
  await wipe();
  serviceId = await newService();
  caio = await newBarber();
});
afterAll(async () => {
  vi.useRealTimers();
  await wipe();
  await getPool().end();
});

async function booked(time: string, phone = mine) {
  const input = request({
    serviceId,
    barberId: caio,
    time,
    customer: { firstName: "Zuleica", lastName: "Quaresma", phone, email: "z@example.com" },
  });
  expect((await book(db, input, now)).status).toBe("booked");
  const { rows } = await sql("select id from appointment order by created_at desc limit 1");
  return rows[0].id as string;
}
async function codeFor(phone: string) {
  const answer = await requestCodeAction("phone", phone);
  if (answer.status !== "sent") throw new Error(answer.status);
  return answer.message.match(/\d{6}/)![0];
}
async function enter(phone = mine) {
  await expect(verifyCodeAction("phone", phone, await codeFor(phone))).rejects.toThrow(
    "redirect /meus-horarios",
  );
}

const html = (node: React.ReactNode) =>
  renderToStaticMarkup(node as never).replaceAll("&amp;", "&");
const entry = async (query: Record<string, string> = {}) =>
  html(await EntryPage({ searchParams: Promise.resolve(query) }));
const list = async () => html(await MyAppointmentsPage({ searchParams: Promise.resolve({}) }));
const detail = async (id: string) =>
  html(await MyAppointmentPage({ params: Promise.resolve({ id }) }));
const status = async (id: string) =>
  (await sql("select status from appointment where id = $1", [id])).rows[0].status;
const private_ = /Zuleica|Quaresma|11900|90000-1111|z@example|Motivo/;

describe("R37 and R45: entering", () => {
  test("R45: the message is in the answer of the request; the phone and the code are not in a page", async () => {
    const answer = await requestCodeAction("phone", "(11) 90000-1111");
    expect(answer).toMatchObject({ status: "sent", seconds: 60 });
    const page = await entry();
    expect(page).toContain(pt.customer.entry.phoneHint);
    expect(page).toContain('href="/"');
    expect(page).not.toMatch(private_);
    expect(await requestCodeAction("phone", "11900001111")).toEqual({
      status: "wait",
      seconds: 60,
      error: "Aguarde 60 segundos para pedir outro código.",
    });
    expect(await requestCodeAction("phone", "11987654321")).toEqual({
      status: "invalid",
      error: pt.customer.entry.phoneErrors.not_example,
    });
  });

  test("R95: the cookie holds only a random value, for 30 minutes", async () => {
    await enter();
    const [{ name, value, options }] = incoming.set;
    expect(name).toBe(cookie);
    expect(value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(options).toMatchObject({ httpOnly: true, sameSite: "lax", maxAge: 1800, path: "/" });
    await expect(entry()).rejects.toThrow("redirect /meus-horarios");
  });

  test("R93: a wrong code says one sentence, and opens nothing", async () => {
    const code = await codeFor(mine);
    const wrong = code === "000000" ? "000001" : "000000";
    expect(await verifyCodeAction("phone", mine, wrong)).toEqual({
      error: pt.customer.entry.wrong,
    });
    for (const [phone, value] of [
      [theirs, code],
      [null, null],
      [{}, []],
    ]) {
      expect(await verifyCodeAction("phone", phone, value)).toEqual({
        error: pt.customer.entry.wrong,
      });
    }
    expect(incoming.cookies.size).toBe(0);
  });

  test("the home page has the link, and only one filled action, repeated", async () => {
    const page = html(await Home());
    expect(page).toContain('href="/entrar"');
    // DESIGN.md: on the home page, the repeats of "Agendar horário" count as one
    const filled = [...page.matchAll(/<a[^>]*class="button"[^>]*>([^<]*)</g)];
    expect(new Set(filled.map((found) => found[1]))).toEqual(new Set([pt.home.book]));
  });
});

describe("R94 and R96: the screens of the access", () => {
  test("R94: the list has the appointments of the phone, without personal data", async () => {
    const id = await booked("10:00");
    const other = await booked("13:00", theirs);
    await enter();
    const page = await list();
    expect(page).toContain("Corte com Caio");
    expect(page).toContain("Terça, 5 de janeiro, às 10:00");
    expect(page).toContain(`/meus-horarios/${id}`);
    expect(page).not.toContain(other);
    expect(page).not.toMatch(private_);
    const one = await detail(id);
    expect(one).toContain(pt.appointment.details.cancel);
    expect(one).not.toMatch(private_);
  });

  test("R94: the empty list says so", async () => {
    await enter();
    expect(await list()).toContain(pt.customer.list.empty);
  });

  test("R96: the one of another phone and an unknown one are not found, and are not canceled", async () => {
    const other = await booked("13:00", theirs);
    await enter();
    for (const id of [other, "x", "00000000-0000-4000-8000-000000000000"]) {
      await expect(detail(id)).rejects.toThrow("not-found");
      expect(await cancelMineAction(id)).toEqual({ status: "not_found" });
    }
    expect(await status(other)).toBe("scheduled");
  });

  test("R40: cancels, and the detail shows it canceled", async () => {
    const id = await booked("10:00");
    await enter();
    expect(await cancelMineAction(id)).toMatchObject({
      status: "answered",
      message: pt.appointment.canceled,
      view: { status: "canceled_by_customer" },
    });
    expect(await status(id)).toBe("canceled_by_customer");
    expect(await detail(id)).toContain("Cancelado");
    expect(await list()).toContain(pt.customer.list.empty);
  });
});

describe("R95: without a valid access", () => {
  const attempts = (id: string) => ({
    list: () => list(),
    detail: () => detail(id),
    cancel: () => cancelMineAction(id),
  });
  async function refused(id: string) {
    for (const [name, attempt] of Object.entries(attempts(id))) {
      await expect(attempt(), name).rejects.toThrow("redirect /entrar?fim=1");
    }
    expect(await status(id)).toBe("scheduled");
  }

  test("R95: none, invented, expired and ended all go to the entrance", async () => {
    const id = await booked("10:00");
    await refused(id);
    incoming.cookies.set(cookie, "a".repeat(43));
    await refused(id);
    incoming.cookies.clear();
    await enter();
    vi.setSystemTime(new Date(now.getTime() + 30 * 60_000));
    await refused(id);
    expect(await entry({ fim: "1" })).toContain(pt.customer.entry.ended);
    expect(await entry()).not.toContain(pt.customer.entry.ended);
  });

  test("R95: after leaving, the old cookie opens nothing", async () => {
    const id = await booked("10:00");
    await enter();
    const old = incoming.cookies.get(cookie)!;
    await expect(signOutCustomerAction()).rejects.toThrow("redirect /entrar");
    expect(incoming.cookies.size).toBe(0);
    incoming.cookies.set(cookie, old);
    await refused(id);
  });
});

describe("R44: the two areas do not open each other", () => {
  test("R44: the access of a customer opens nothing of the staff", async () => {
    await enter();
    await expect(AgendaPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "redirect /equipe/entrar",
    );
  });

  test("R44: a session of the staff does not open the appointments of a customer", async () => {
    const id = await booked("10:00");
    for (const role of ["admin", "barber"] as const) {
      const user = await createUser(role);
      incoming.headers = new Headers({ cookie: (await signIn(user.email)).cookie });
      await expect(list()).rejects.toThrow("redirect /entrar?fim=1");
      await expect(detail(id)).rejects.toThrow("redirect /entrar?fim=1");
      await expect(cancelMineAction(id)).rejects.toThrow("redirect /entrar?fim=1");
    }
    expect(await status(id)).toBe("scheduled");
  });
});
