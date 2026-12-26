// The screens of the account: the actions, the cookie and the HTML, over a real database
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import { bookAction } from "@/app/(default)/agendar/actions";
import BookingPage from "@/app/(default)/agendar/page";
import { createAccountAction } from "@/app/(default)/criar-conta/actions";
import CreateAccountPage from "@/app/(default)/criar-conta/page";
import { requestCodeAction, verifyCodeAction } from "@/app/(default)/entrar/actions";
import EntryPage from "@/app/(default)/entrar/page";
import MyAppointmentsPage from "@/app/(default)/meus-horarios/page";
import * as accountActions from "@/app/(default)/minha-conta/actions";
import PhonePage from "@/app/(default)/minha-conta/celular/page";
import EmailPage from "@/app/(default)/minha-conta/email/page";
import NamePage from "@/app/(default)/minha-conta/nome/page";
import AccountPage from "@/app/(default)/minha-conta/page";
import { BookingMemory } from "@/components/BookingMemory";
import { pt } from "@/i18n/pt";
import { book } from "@/server/booking/book";
import { newLinkCode } from "@/server/booking/link-code";
import { getPool } from "@/server/db/client";
import { addDays, wallClock } from "@/server/booking/calendar";
import { db, newBarber, newService, request, sql, wipe } from "./booking-helpers";

// R105: codes are only asked for with the demo on
process.env.DEMO_MODE = "on";

const incoming = vi.hoisted(() => ({ cookies: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) =>
      incoming.cookies.has(name) ? { name, value: incoming.cookies.get(name)! } : undefined,
    set: (name: string, value: string) => void incoming.cookies.set(name, value),
    delete: (name: string) => void incoming.cookies.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("next/navigation", async (original) => ({
  unstable_rethrow: (await original<typeof import("next/navigation")>()).unstable_rethrow,
  useRouter: () => ({}),
  RedirectType: { replace: "replace" },
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));

const cookie = "sam_barber_access";
const mine = "11900001111";
const theirs = "11900002222";
const email = "zuleica@example.com";
const text = pt.customer;
let serviceId = "";
let barberId = "";
// The actions use the real clock: a day far enough from the 2 hours of R20
const date = addDays(wallClock(new Date()).date, 3);

beforeEach(async () => {
  incoming.cookies.clear();
  await wipe();
  serviceId = await newService();
  barberId = await newBarber();
});
afterAll(async () => {
  await wipe();
  await getPool().end();
});

const html = (node: ReactNode) => renderToStaticMarkup(node as never).replaceAll("&amp;", "&");
const query = (values: Record<string, string> = {}) => ({
  searchParams: Promise.resolve(values),
});
const list = async (values?: Record<string, string>) =>
  html(await MyAppointmentsPage(query(values)));
const account = async (values?: Record<string, string>) => html(await AccountPage(query(values)));

async function enter(phone = mine) {
  await sql("delete from verification_code");
  const answer = await requestCodeAction("phone", phone);
  if (answer.status !== "sent") throw new Error(answer.status);
  const code = answer.message.match(/\d{6}/)![0];
  await expect(verifyCodeAction("phone", phone, code)).rejects.toThrow("redirect /meus-horarios");
}
async function booked(time: string, phone = mine) {
  const customer = { firstName: "Outro", lastName: "Nome", phone, email: "" };
  const input = request({ serviceId, barberId, date, time, customer });
  expect((await book(db, input, new Date())).status).toBe("booked");
}
async function newAccount(phone = mine, address = email) {
  await enter(phone);
  const fields = { firstName: "Zuleica", lastName: "Quaresma", email: address };
  await expect(createAccountAction(fields)).rejects.toThrow("redirect /meus-horarios?criada=1");
}
const count = async (table: string) =>
  Number((await sql(`select count(*) from ${table}`)).rows[0].count);
const codeIn = (answer: { status: string; message?: string }) => answer.message!.match(/\d{6}/)![0];

async function confirmAddress() {
  const asked = await accountActions.requestEmailChangeAction(email);
  await expect(accountActions.confirmEmailAction(email, codeIn(asked as never))).rejects.toThrow(
    "redirect /minha-conta?feito=email",
  );
}

describe("R41: creating the account", () => {
  test("R41: the list of the phone offers it, and the phone is not typed", async () => {
    await enter();
    const page = await list();
    expect(page).toContain(text.list.keepTitle);
    expect(page).toContain('href="/criar-conta"');
    const form = html(await CreateAccountPage());
    expect(form).toContain("(11) 90000-1111");
    expect(form).not.toContain('type="tel"');
    expect(form).toMatch(/value="pessoa\d{4}@example\.com"/);
    expect(form).toContain(pt.booking.customer.exampleNotice);
  });

  test("R41: without an access the page goes to the entrance", async () => {
    await expect(CreateAccountPage()).rejects.toThrow("redirect /entrar?fim=1");
    const fields = { firstName: "Zuleica", lastName: "Quaresma", email: "" };
    await expect(createAccountAction(fields)).rejects.toThrow("redirect /entrar?fim=1");
    expect(await count("customer_account")).toBe(0);
  });

  test("R41: refused fields come back with words, and nothing is created", async () => {
    await enter();
    const fields = { firstName: "", lastName: "Quaresma", email: "z@real.com" };
    expect(await createAccountAction(fields)).toEqual({
      errors: {
        firstName: pt.booking.fieldErrors.firstName.required,
        email: pt.booking.fieldErrors.email.not_example,
      },
    });
    expect(await count("customer_account")).toBe(0);
  });
});

describe("R99: the history by tabs", () => {
  test("R99: says it was created, shows the tabs and each empty one", async () => {
    await newAccount();
    const page = await list({ criada: "1" });
    expect(page).toContain(text.list.created);
    expect(page).toContain(text.list.emptyTabs.upcoming);
    expect(page).toContain('href="/meus-horarios?aba=anteriores"');
    expect(page).toContain('href="/minha-conta"');
    expect(page).not.toContain(text.list.keepTitle);
    expect(await list({ aba: "anteriores" })).toContain(text.list.emptyTabs.past);
    expect(await list({ aba: "cancelados" })).toContain(text.list.emptyTabs.canceled);
  });

  test("R99: what has no result shows no state, and only what is to come is opened", async () => {
    await booked("10:00");
    await newAccount();
    expect(await list()).toMatch(/Agendado.*Ver agendamento/);
    await sql(
      `update appointment set starts_at = starts_at - interval '7 days',
         ends_at = ends_at - interval '7 days'`,
    );
    const past = await list({ aba: "anteriores" });
    expect(past).toContain("Corte com Caio");
    expect(past).not.toContain("Agendado");
    expect(past).not.toContain(text.list.see);
  });
});

describe("R44: the account is only for who entered in it", () => {
  const pages = [
    () => account(),
    async () => html(await NamePage()),
    async () => html(await EmailPage()),
    async () => html(await PhonePage()),
  ];

  test("R44: without an account, its pages open nothing", async () => {
    await newAccount();
    incoming.cookies.clear();
    for (const page of pages) await expect(page()).rejects.toThrow("redirect /entrar?fim=1");
    incoming.cookies.set(cookie, newLinkCode());
    for (const page of pages) await expect(page()).rejects.toThrow("redirect /entrar?fim=1");
    // The access of a phone, also of a phone without an account, stays in its list
    await enter(theirs);
    for (const page of pages) await expect(page()).rejects.toThrow(/redirect \/meus-horarios$/);
  });

  test("R44: without an account, every action of the account is refused", async () => {
    await newAccount();
    incoming.cookies.clear();
    await enter(theirs);
    const before = (await sql("select * from customer_account")).rows;
    const { updateNameAction, deleteAccountAction, requestEmailChangeAction } = accountActions;
    const { confirmEmailAction, requestPhoneChangeAction, changePhoneAction } = accountActions;
    const calls = [
      () => updateNameAction({ firstName: "Outra", lastName: "Pessoa" }),
      () => deleteAccountAction(),
      () => requestEmailChangeAction(email),
      () => confirmEmailAction(email, "123456"),
      () => requestPhoneChangeAction(theirs, "phone"),
      () => changePhoneAction({ phone: theirs, proof: "phone", newCode: "1", proofCode: "2" }),
    ];
    for (const call of calls) await expect(call()).rejects.toThrow("redirect /entrar?fim=1");
    expect((await sql("select * from customer_account")).rows).toEqual(before);
  });
});

describe("R36 and R102: the data of the account", () => {
  test("R36: shown whole to the owner; the e-mail says when it is not confirmed", async () => {
    await newAccount();
    const page = await account();
    for (const value of ["Zuleica Quaresma", "(11) 90000-1111", email]) {
      expect(page).toContain(value);
    }
    expect(page).toContain(text.account.unconfirmed);
    expect(page).toContain(text.account.confirmEmail);
    await confirmAddress();
    const confirmed = await account({ feito: "email" });
    expect(confirmed).toContain(text.account.done.email);
    expect(confirmed).toContain(text.account.changeEmail);
    expect(confirmed).not.toContain(text.account.unconfirmed);
    expect(html(await PhonePage())).toContain(text.account.whereOptions.email);
  });

  test("R36: without an e-mail, adding it; and no choice of proof", async () => {
    await newAccount(mine, "");
    expect(await account()).toContain(text.account.addEmail);
    expect(html(await PhonePage())).not.toContain(text.account.whereOptions.email);
  });

  test("R42: the name is edited, and a refused one is said", async () => {
    await newAccount();
    const { updateNameAction } = accountActions;
    expect(await updateNameAction({ firstName: "", lastName: "Silva" })).toEqual({
      errors: { firstName: pt.booking.fieldErrors.firstName.required },
    });
    await expect(updateNameAction({ firstName: "Ana", lastName: "Silva" })).rejects.toThrow(
      "redirect /minha-conta?feito=nome",
    );
    expect(await account()).toContain("Ana Silva");
  });

  test("R47: enters by the confirmed e-mail; another one is told only after the code", async () => {
    await newAccount();
    await confirmAddress();
    incoming.cookies.clear();
    expect(html(await EntryPage(query()))).toContain(text.entry.byEmail);
    const byEmail = async (address: string) => {
      await sql("delete from verification_code");
      const asked = await requestCodeAction("email", address);
      return verifyCodeAction("email", address, codeIn(asked as never));
    };
    expect(await byEmail("ninguem@example.com")).toEqual({ error: text.entry.noAccount });
    await expect(byEmail(email)).rejects.toThrow("redirect /meus-horarios");
    expect(await account()).toContain("Zuleica Quaresma");
  });

  test("R101: changes the number with the two codes", async () => {
    await newAccount();
    const { requestPhoneChangeAction, changePhoneAction } = accountActions;
    expect(await requestPhoneChangeAction(mine, "phone")).toEqual({
      status: "invalid",
      error: text.account.samePhone,
    });
    await sql("delete from verification_code");
    const asked = await requestPhoneChangeAction(theirs, "phone");
    if (asked.status !== "sent") throw new Error(asked.status);
    const code = (message: string) => message.match(/\d{6}/)![0];
    const input = { phone: theirs, proof: "phone", newCode: code(asked.newMessage) };
    expect(await changePhoneAction({ ...input, proofCode: "000000" })).toEqual({
      error: text.account.wrongCodes,
    });
    const proofCode = code(asked.proofMessage);
    await expect(changePhoneAction({ ...input, proofCode })).rejects.toThrow(
      "redirect /minha-conta?feito=celular",
    );
    expect(await account()).toContain("(11) 90000-2222");
  });

  test("R43: deleting goes to the entrance, and the cookie opens nothing", async () => {
    await booked("10:00");
    await newAccount();
    const old = incoming.cookies.get(cookie)!;
    await expect(accountActions.deleteAccountAction()).rejects.toThrow(
      "redirect /entrar?excluida=1",
    );
    expect(incoming.cookies.has(cookie)).toBe(false);
    expect(await count("customer_account")).toBe(0);
    expect(await count("appointment")).toBe(1);
    expect(html(await EntryPage(query({ excluida: "1" })))).toContain(text.entry.deleted);
    incoming.cookies.set(cookie, old);
    await expect(list()).rejects.toThrow("redirect /entrar?fim=1");
  });
});

describe("R100: booking while connected", () => {
  const step4 = async () => {
    const chosen = { servico: serviceId, barbeiro: barberId, dia: date, hora: "10:00" };
    const page = await BookingPage({
      params: Promise.resolve({}),
      searchParams: Promise.resolve(chosen),
    });
    return html(createElement(BookingMemory, null, page));
  };
  const form = (extra: Record<string, string> = {}) => {
    const data = new FormData();
    const fields = {
      ...{ servico: serviceId, barbeiro: barberId, dia: date, hora: "10:00" },
      ...{ codigo: newLinkCode(), preco: "5000", duracao: "60", aviso: "0" },
      ...{ firstName: "Outro", lastName: "Nome", phone: "", email: "" },
      ...extra,
    };
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    return data;
  };
  const phones = async () =>
    (await sql("select customer_phone from appointment")).rows.map((row) => row.customer_phone);

  test("R100: the form comes filled, with the phone as text", async () => {
    await newAccount();
    const page = await step4();
    for (const value of ['value="Zuleica"', 'value="Quaresma"', `value="${email}"`]) {
      expect(page).toContain(value);
    }
    expect(page).toContain("(11) 90000-1111");
    expect(page).toContain('name="conectado"');
    expect(page).not.toContain('name="phone"');
    incoming.cookies.clear();
    const guest = await step4();
    expect(guest).toContain('name="phone"');
    expect(guest).not.toContain('name="conectado"');
    expect(guest).not.toContain("Zuleica");
  });

  test("R100: the phone is the one of the account, whatever the form sends", async () => {
    await newAccount();
    expect((await bookAction(form({ conectado: "1", phone: theirs }))).status).toBe("booked");
    expect(await phones()).toEqual([mine]);
  });

  test("R100: disconnected with the form open, nothing is booked", async () => {
    await newAccount();
    incoming.cookies.clear();
    expect(await bookAction(form({ conectado: "1", phone: theirs }))).toEqual({
      status: "confirm_again",
      message: pt.booking.disconnected,
    });
    expect(await phones()).toEqual([]);
  });

  test("R28: who is connected reads about the limit without a phone to change", async () => {
    await newAccount();
    for (const hora of ["10:00", "11:00"]) await bookAction(form({ conectado: "1", hora }));
    expect(await bookAction(form({ conectado: "1", hora: "12:00" }))).toEqual({
      status: "confirm_again",
      message: pt.booking.accountTooMany,
    });
  });
});
