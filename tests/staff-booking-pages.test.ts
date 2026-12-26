// The screens of the booking by the staff and of the notices, as HTML
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import NewBookingPage, {
  generateMetadata as newMetadata,
} from "@/app/(default)/equipe/agenda/novo/page";
import NoticesPage from "@/app/(default)/equipe/avisos/page";
import AgendaPage from "@/app/(default)/equipe/page";
import { BookingMemory } from "@/components/BookingMemory";
import { sendBooking } from "@/components/send-booking";
import { StaffConfirmation } from "@/components/StaffConfirmation";
import { pt } from "@/i18n/pt";
import { book } from "@/server/booking/book";
import { newLinkCode } from "@/server/booking/link-code";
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
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("next/navigation", async (original) => ({
  unstable_rethrow: (await original<typeof import("next/navigation")>()).unstable_rethrow,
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
vi.mock("@/server/booking/link-code", async (original) => {
  const actual = await original<typeof import("@/server/booking/link-code")>();
  return { ...actual, newLinkCode: vi.fn(actual.newLinkCode) };
});

const day = "2027-01-05"; // tomorrow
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

async function signedIn(role: "admin" | "barber") {
  const user = await createUser(role);
  if (role === "barber") await updateBarber(db, user.barberId, { name: "Ana", hours: everyDay() });
  incoming.headers = new Headers({ cookie: (await signIn(user.email)).cookie });
  return user;
}

const html = (node: ReactNode) =>
  renderToStaticMarkup(createElement(BookingMemory, null, node)).replaceAll("&amp;", "&");
const props = <T extends object>(params: T) => ({ searchParams: Promise.resolve(params) });
const open = async (params: Record<string, string> = {}) =>
  html(await NewBookingPage(props(params)));
const hidden = (page: string) =>
  [...page.matchAll(/<input type="hidden" name="(\w+)" value="([^"]*)"/g)].map(
    ([, name, value]) => `${name}=${value}`,
  );
const checked = (page: string) =>
  [...page.matchAll(/<input[^>]*checked=""[^>]*>/g)].map(
    ([input]) => input.match(/value="([^"]*)"/)![1],
  );

describe("R81: the steps", () => {
  test("the admin has four, and the barber three", async () => {
    await signedIn("admin");
    expect(await open()).toContain("Passo 1 de 4");
    expect(await open({ servico: serviceId })).toContain("Novo agendamento: barbeiro");
    const time = await open({ servico: serviceId, barbeiro: caio });
    expect(time).toContain("Passo 3 de 4");
    expect(time).toContain('action="/equipe/agenda/novo"');
    expect(time).not.toContain('"/agendar');
    const customer = await open({ servico: serviceId, barbeiro: caio, dia: day, hora: "10:00" });
    expect(customer).toContain("Passo 4 de 4");
    expect(customer).toContain("Novo agendamento: cliente");

    await signedIn("barber");
    expect(await open()).toContain("Passo 1 de 3");
    expect(await open({ servico: serviceId })).toContain("Passo 2 de 3");
    expect(await open({ servico: serviceId, dia: day, hora: "10:00" })).toContain("Passo 3 de 3");
    expect(await newMetadata(props({ servico: serviceId }))).toEqual({
      title: "Novo agendamento: horário: SAM Barber",
    });
  });

  test("the day and the barber of the agenda come marked in their steps", async () => {
    await signedIn("admin");
    const first = await open({ dia: "2027-01-08", barbeiro: caio });
    expect(hidden(first)).toEqual(["dia=2027-01-08", `barbeiro=${caio}`, "passo=2"]);
    // with "passo=2" the barber is asked again, and is marked
    const second = await open({
      dia: "2027-01-08",
      barbeiro: caio,
      servico: serviceId,
      passo: "2",
    });
    expect(second).toContain("Passo 2 de 4");
    expect(checked(second)).toEqual([caio]);
    const third = await open({ dia: "2027-01-08", barbeiro: caio, servico: serviceId });
    expect(checked(third)).toEqual(["2027-01-08"]);
  });

  test("the words that talk about the customer are the ones of the staff", async () => {
    await signedIn("admin");
    vi.setSystemTime(new Date("2027-01-05T12:00:00Z")); // 09:00, an hour before
    const page = await open({ servico: serviceId, barbeiro: caio, dia: day, hora: "10:00" });
    expect(page).toContain("O cliente não poderá cancelar pelo link.");
    expect(page).not.toContain("você não poderá");
  });
});

describe("the cares of this screen", () => {
  test("1: a session that ended is not read as a lost answer", async () => {
    const { redirect } = await vi.importActual<typeof import("next/navigation")>("next/navigation");
    const to = async () => redirect("/equipe/entrar");
    await expect(sendBooking(to, new FormData())).rejects.toMatchObject({
      digest: expect.stringContaining("NEXT_REDIRECT"),
    });
    const down = async () => {
      throw new TypeError("fetch failed");
    };
    expect(await sendBooking(down, new FormData())).toEqual({ status: "unknown" });
  });

  test("2: R83, no code is drawn and no field sends one", async () => {
    await signedIn("admin");
    vi.mocked(newLinkCode).mockClear();
    const page = await open({ servico: serviceId, barbeiro: caio, dia: day, hora: "10:00" });
    expect(hidden(page).map((field) => field.split("=")[0])).toEqual([
      "servico",
      "barbeiro",
      "dia",
      "hora",
      "preco",
      "duracao",
      "aviso",
    ]);
    expect(newLinkCode).not.toHaveBeenCalled();
  });

  test("3 and 8: after confirming, two new documents: the agenda and another booking", async () => {
    const labels = pt.agenda.booking.confirmation;
    const agendaHref = `/equipe?dia=${day}&barbeiro=${caio}`;
    const page = html(
      createElement(StaffConfirmation, { summary: "x", messages: [], agendaHref, labels }),
    );
    expect(page).toContain(`href="${agendaHref}" class="button">Ver na agenda</a>`);
    expect(page).toContain('href="/equipe/agenda/novo" class="button button-outline"');
    expect(page).toContain("O link vai só na mensagem do cliente.");

    // another document draws another phone of example (R66)
    await signedIn("admin");
    const phones = new Set<string>();
    for (let n = 0; n < 4; n++) {
      const form = await open({ servico: serviceId, barbeiro: caio, dia: day, hora: "10:00" });
      expect(form).toContain('value="Pessoa"');
      phones.add(form.match(/\(11\) 90000-\d{4}/)![0]);
    }
    expect(phones.size).toBeGreaterThan(1);
  });

  test("5: a barber without working hours reads why, in the step of the time", async () => {
    const user = await signedIn("barber");
    await updateBarber(db, user.barberId, { name: "Ana", hours: everyDay([]) });
    for (const passo of ["", "1", "2", "3"]) {
      const page = await open({ servico: serviceId, ...(passo ? { passo } : {}) });
      if (passo === "1") {
        expect(page).toContain("Passo 1 de 3");
        continue;
      }
      expect(page).toContain("Seu expediente ainda não foi cadastrado. Fale com o admin.");
      expect(page).toContain("Passo 2 de 3");
      expect(page).not.toContain("Caio");
    }
  });

  test("6: R15, the barber of the address counts for nothing for a barber", async () => {
    await signedIn("barber");
    const chosen = { barbeiro: caio };
    for (const params of [
      { ...chosen },
      { ...chosen, servico: serviceId },
      { ...chosen, servico: serviceId, passo: "2" },
      { ...chosen, servico: serviceId, dia: day, hora: "10:00" },
    ]) {
      const page = await open(params);
      expect(page).not.toContain(caio);
      expect(page).not.toContain("Caio");
      expect(page).not.toContain("barbeiro=");
    }
  });
});

describe("the button of the agenda", () => {
  const button = async (params: Record<string, string>) =>
    html(await AgendaPage(props(params))).match(
      /href="(\/equipe\/agenda\/novo[^"]*)">Novo agendamento<\/a>/,
    )![1];

  test("R59: it takes the day only when it can be booked", async () => {
    await signedIn("admin");
    const path = "/equipe/agenda/novo";
    expect(await button({})).toBe(`${path}?dia=2027-01-04`);
    expect(await button({ dia: "2027-02-03" })).toBe(`${path}?dia=2027-02-03`);
    expect(await button({ dia: "2027-02-04" })).toBe(path);
    expect(await button({ dia: "2027-01-03" })).toBe(path);
    expect(await button({ dia: day, barbeiro: caio })).toBe(`${path}?dia=${day}&barbeiro=${caio}`);
  });

  test("R15: never a barber for a barber", async () => {
    await signedIn("barber");
    expect(await button({ dia: day, barbeiro: caio })).toBe(`/equipe/agenda/novo?dia=${day}`);
  });
});

describe("R84: the screen of the notices", () => {
  const openNotices = async (params: Record<string, string> = {}) =>
    html(await NoticesPage(props(params)));
  const booked = async (n: number) => {
    const result = await book(
      db,
      request({
        serviceId,
        barberId: caio,
        time: `${9 + n}:00`.padStart(5, "0"),
        customer: {
          firstName: "Zuleica Segunda",
          lastName: "Quaresma",
          phone: phone(7391 + n),
          email: "zuleica@example.com",
        },
      }),
      now,
    );
    if (result.status !== "booked") throw new Error(result.status);
  };

  test("R30, R32 and R76: what each item says, and what never gets there", async () => {
    await signedIn("admin");
    await booked(1);
    await sql("update notification set status = 'failed' where channel = 'email'");
    const page = await openNotices();
    for (const part of [
      "Nesta demonstração, os avisos são simulados. Nada é enviado.",
      "Agendamento marcado",
      "WhatsApp",
      "E-mail",
      "Simulado",
      "Falhou",
      "Corte com Caio, terça, 5 de janeiro, às 10:00",
      "Zuleica Q•••",
      "Zuleica Q, sobrenome oculto",
    ]) {
      expect(page).toContain(part);
    }
    for (const part of ["Segunda Quaresma", "Quaresma", "7392", "zuleica@", "example.com"]) {
      expect(page).not.toContain(part);
    }
    const { rows } = await sql("select id, cancel_token_hash as hash from appointment");
    expect(page).toContain(`href="/equipe/agenda/${rows[0].id}"`);
    expect(page).not.toContain(rows[0].hash);

    const failed = await openNotices({ filtro: "falha" });
    expect(failed).toContain("Falhou");
    expect(failed).not.toContain("Simulado<");
  });

  test("7: the tabs go to the first page, and each empty page has its words", async () => {
    await signedIn("admin");
    const older = "1000000.00000000-0000-4000-8000-000000000000";
    expect(await openNotices()).toContain("Nenhum aviso ainda.");
    expect(await openNotices({ filtro: "falha" })).toContain("Nenhum aviso com falha.");
    expect(await openNotices({ antes: "x" })).toContain("Nenhum aviso ainda.");
    for (const filtro of ["", "falha"]) {
      const page = await openNotices({ antes: older, ...(filtro ? { filtro } : {}) });
      expect(page).toContain("Nenhum aviso mais antigo.");
      expect(page).not.toContain("Nenhum aviso ainda.");
      expect(page).toContain("Voltar aos mais novos");
      // neither tab keeps the place of the page
      expect(page).not.toContain("antes=");
    }
  });

  test("51 notices: a link to the older ones, in the same tab", async () => {
    await signedIn("admin");
    await booked(0);
    // one notice for each of 51 canceled appointments, which may share the same time
    await sql(`
      with copies as (
        insert into appointment (barber_id, service_id, service_name, price_cents, starts_at,
          ends_at, status, customer_first_name, customer_last_name, customer_phone,
          cancel_token_hash)
        select barber_id, service_id, service_name, price_cents, starts_at, ends_at,
          'canceled_by_customer', customer_first_name, customer_last_name, customer_phone,
          encode(sha256(convert_to(n::text, 'UTF8')), 'hex')
        from appointment, generate_series(1, 51) as n
        returning id
      )
      insert into notification (appointment_id, channel, kind, status)
      select id, 'whatsapp', 'canceled', 'failed' from copies`);
    const page = await openNotices({ filtro: "falha" });
    const href = page.match(/href="([^"]*)">Mais antigos/)![1];
    expect(href).toMatch(/^\/equipe\/avisos\?filtro=falha&antes=\d+\.[0-9a-f-]{36}$/);
  });

  test("R12: a barber is refused, and has no menu", async () => {
    await signedIn("barber");
    await expect(NoticesPage(props({}))).rejects.toThrow("forbidden");
    expect(html(await AgendaPage(props({})))).not.toContain("/equipe/avisos");
  });
});
