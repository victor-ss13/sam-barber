// The pages of the agenda as HTML: what each person sees, and what never gets there
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import CancelPage, {
  generateMetadata as cancelMetadata,
} from "@/app/(default)/equipe/agenda/[id]/cancelar/page";
import DetailsPage, {
  generateMetadata as detailsMetadata,
} from "@/app/(default)/equipe/agenda/[id]/page";
import { agendaScale, nowOn, placeOf } from "@/app/(default)/equipe/agenda-view";
import AgendaPage, { generateMetadata as agendaMetadata } from "@/app/(default)/equipe/page";
import { hashLinkCode, newLinkCode } from "@/server/booking/link-code";
import { getPool } from "@/server/db/client";
import { newBarber, newService, now, phone, setStatus, sql, wipe } from "./booking-helpers";
import { createUser, signIn } from "./helpers";

const request = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => request.headers }));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("next/navigation", () => ({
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

const day = "2027-01-05";
let serviceId = "";
let own = "";
let other = "";
let cookies = { admin: "", barber: "" };

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now });
  await wipe();
  serviceId = await newService();
  const admin = await createUser("admin");
  const barber = await createUser("barber");
  own = barber.barberId;
  await sql("update barber set name = 'Caio' where id = $1", [own]);
  other = await newBarber("Beto");
  cookies = {
    admin: (await signIn(admin.email)).cookie,
    barber: (await signIn(barber.email)).cookie,
  };
});
afterAll(async () => {
  vi.useRealTimers();
  await wipe();
  await getPool().end();
});

async function insert(barberId: string, at = `${day} 10:15`, status = "scheduled") {
  const { rows } = await sql(
    `insert into appointment (barber_id, service_id, service_name, price_cents, starts_at, ends_at,
       status, customer_first_name, customer_last_name, customer_phone, customer_email, cancel_token_hash)
     select $1, $2, 'Corte', 5000, t, t + interval '30 minutes', $4, 'Pessoa Segundonome',
       'Zyxsobrenome', $5, 'zyxcorreio@example.com', $6
     from (select $3::timestamp at time zone 'America/Sao_Paulo' as t) as x returning id`,
    [barberId, serviceId, at, status, phone(8642), hashLinkCode(newLinkCode())],
  );
  return rows[0].id as string;
}
type Query = { dia?: string | string[]; barbeiro?: string | string[] };
const as = (role: "admin" | "barber") => {
  request.headers = new Headers({ cookie: cookies[role] });
};
const agenda = async (query: Query = { dia: day }) =>
  renderToStaticMarkup(await AgendaPage({ searchParams: Promise.resolve(query) }));
const props = (id: string, query: Query = {}) => ({
  params: Promise.resolve({ id }),
  searchParams: Promise.resolve(query),
});
const details = async (id: string, query?: Query) =>
  renderToStaticMarkup(await DetailsPage(props(id, query)));
// The text on the screen and the text of a screen reader
const without = (html: string, mark: string) =>
  html.replace(new RegExp(`<span ${mark}[^>]*>[^<]*</span>`, "g"), "").replace(/<[^>]*>/g, "");
const seen = (html: string) => without(html, 'class="sr-only"');
const spoken = (html: string) => without(html, 'aria-hidden="true"');
const personal = /Segundonome|Zyxsobrenome|zyxcorreio|11900008642|90000-8642|[0-9a-f]{64}/;

describe("R12: the page of the barber", () => {
  test("ignores the barber of the address", async () => {
    const mine = await insert(own);
    const theirs = await insert(other);
    as("barber");
    for (const barbeiro of [undefined, other, [other, own], "x"]) {
      const html = await agenda({ dia: day, barbeiro });
      expect(html).toContain("Minha agenda");
      expect(html).toContain(`/equipe/agenda/${mine}"`);
      expect([theirs, other, "Beto"].filter((value) => html.includes(value))).toEqual([]);
    }
  });

  test("R75: of another, unknown and malformed have the same title and the same 404", async () => {
    const theirs = await insert(other);
    as("barber");
    for (const id of [theirs, randomUUID(), "x"]) {
      await expect(details(id)).rejects.toThrow("not-found");
      expect(await detailsMetadata(props(id))).toEqual({
        title: "Agendamento não encontrado: SAM Barber",
      });
    }
  });
});

describe("the page of the admin", () => {
  test("opens the first barber when the chosen one is unknown or not in the day", async () => {
    await insert(own);
    as("admin");
    // The one whose tab is marked, among the barbers above the list
    const marked = (html: string) =>
      /aria-current="true"[^>]*>(Beto|Caio)</.exec(html.slice(html.indexOf("Próximo dia")))?.[1];
    expect(marked(await agenda({ dia: day, barbeiro: own }))).toBe("Caio");
    for (const barbeiro of [undefined, randomUUID(), "x", "", [own, own]]) {
      expect(marked(await agenda({ dia: day, barbeiro }))).toBe("Beto");
    }
  });

  test("goes to the details and back to the same day and barber", async () => {
    const id = await insert(own);
    as("admin");
    expect(await agenda({ dia: day, barbeiro: own })).toContain(
      `href="/equipe/agenda/${id}?barbeiro=${own}"`,
    );
    const back = (html: string) => /href="([^"]*)"[^>]*>Voltar à agenda/.exec(html)?.[1];
    expect(back(await details(id, { barbeiro: other }))).toBe(
      `/equipe?dia=${day}&amp;barbeiro=${other}`,
    );
    // Without a valid one, the barber of the appointment
    for (const barbeiro of [undefined, "x", [other, other]]) {
      expect(back(await details(id, { barbeiro }))).toBe(`/equipe?dia=${day}&amp;barbeiro=${own}`);
    }
    as("barber");
    expect(back(await details(id, { barbeiro: other }))).toBe(`/equipe?dia=${day}`);
  });
});

test.each(["admin", "barber"] as const)("R76: no complete data for the %s", async (role) => {
  const id = await insert(own);
  await insert(own, `${day} 10:15`, "canceled_by_customer");
  as(role);
  const pages = [await agenda(), await details(id)];
  for (const html of pages) {
    expect(seen(html)).toContain("Pessoa Z•••");
    expect(spoken(html)).toMatch(/Pessoa Z,? sobrenome oculto/);
    expect(spoken(html)).not.toContain("•");
    expect(personal.test(html)).toBe(false);
  }
  expect(pages[0]).toContain("Cancelados neste dia");
  expect(pages[1]).toContain("(11) 9••••-••42");
  expect(pages[1].includes("Barbeiro<")).toBe(role === "admin");
  const titles = [
    await agendaMetadata({ searchParams: Promise.resolve({ dia: day }) }),
    await detailsMetadata(props(id)),
  ];
  expect(titles).toEqual([
    { title: `${role === "admin" ? "Agenda" : "Minha agenda"}, terça, 5 de janeiro: SAM Barber` },
    { title: "Agendamento: SAM Barber" },
  ]);
});

test("the name of a block is its own content, in the order of the screen", async () => {
  await insert(own);
  await insert(own, `${day} 10:15`, "canceled_by_customer");
  as("admin");
  // only the blocks, which have an id: "Novo agendamento" also starts with this address
  const blocks = (await agenda()).match(/<a [^>]*href="\/equipe\/agenda\/[0-9a-f]{8}-.*?<\/a>/g)!;
  expect(blocks.join()).not.toContain("aria-label");
  expect(blocks.map((html) => spoken(html).replace(/\s+/g, " "))).toEqual([
    "10:15 às 10:45 Corte Pessoa Z sobrenome oculto Agendado",
    "10:15 às 10:45 Corte Caio Pessoa Z sobrenome oculto Cancelado",
  ]);
});

test("R72: the days in the address", async () => {
  as("barber");
  const today = await agenda({});
  expect(today).toContain("Segunda, 4 de janeiro de 2027");
  expect(today).not.toContain(">Hoje<");
  expect(today).not.toContain("não é válida");
  const invalid = await agenda({ dia: "2027-02-30" });
  expect(invalid).toContain("Segunda, 4 de janeiro de 2027");
  expect(invalid).toContain("A data do endereço não é válida");
  expect(await agenda({ dia: day })).toContain(">Hoje<");
  expect(await agenda({ dia: "2000-01-01" })).not.toContain("Dia anterior");
  expect(await agenda({ dia: "2999-12-31" })).not.toContain("Próximo dia");
});

test("R73: the line of now goes between what started and what did not", async () => {
  // It is 12:00 of January 4
  await insert(own, "2027-01-04 11:00");
  await insert(own, "2027-01-04 11:45");
  await insert(own, "2027-01-04 15:00");
  as("barber");
  const list = /<ol>.*?<\/ol>/.exec(await agenda({}))![0].replace(/<[^>]*>/g, " ");
  expect(list).toMatch(/11:00.*Aguardando.*11:45.*Agendado.*Agora, 12:00.*15:00.*Agendado/);
  expect(await agenda({ dia: day })).not.toContain("Agora, ");
});

describe("the buttons of the details, by the state and the clock of the server", () => {
  const start = new Date("2027-01-05T13:15:00Z"); // 10:15 in São Paulo
  const before = new Date(start.getTime() - 1);
  // The buttons, the filled ones marked, and the texts between the data and them
  async function below(id: string) {
    const html = (await details(id)).split("</dl>")[1];
    const buttons = [...html.matchAll(/<(?:button|a)[^>]*class="([^"]*)"[^>]*>([^<]*)</g)].map(
      ([, names, label]) => (names === "button" ? `[${label}]` : label),
    );
    const notes = [...html.matchAll(/<p>([^<]*)<\/p>/g)].map(([, note]) => note);
    return [...notes.filter((note) => !note.includes("JavaScript")), ...buttons];
  }
  const later = "Você pode marcar o resultado a partir das 10:15.";
  const cancel = "Cancelar agendamento";
  const now3 = ["[Marcar como concluído]", "Registrar falta", cancel];
  const ask = "Se foi engano, peça ao admin para corrigir.";

  test.each([
    ["scheduled", before, [later, cancel], [later, cancel]],
    ["scheduled", start, now3, now3],
    ["completed", start, ["Corrigir para falta"], [ask]],
    ["no_show", start, ["Corrigir para concluído"], [ask]],
    ["canceled_by_customer", start, [], []],
    ["canceled_by_shop", start, [], []],
  ] as const)("%s at %s", async (status, time, admin, barber) => {
    const id = await insert(own);
    await setStatus(status);
    vi.setSystemTime(time);
    as("admin");
    expect(await below(id)).toEqual(admin);
    as("barber");
    expect(await below(id)).toEqual(barber);
  });

  test("another day is said with the day", async () => {
    const id = await insert(own);
    as("barber");
    expect(await below(id)).toEqual([
      "Você pode marcar o resultado a partir de terça, 5 de janeiro, às 10:15.",
      cancel,
    ]);
  });
});

describe("R10 and R78: the page of the cancellation, and where the reason appears", () => {
  const cancelPage = async (id: string, query?: Query) =>
    renderToStaticMarkup(await CancelPage(props(id, query)));

  test("has the form while it is scheduled, and goes back to the same list", async () => {
    const id = await insert(own);
    as("admin");
    const html = await cancelPage(id, { barbeiro: other });
    expect(html).toContain(
      "Corte, terça, 5 de janeiro, às 10:15. O cliente será avisado do cancelamento, mas não do motivo.",
    );
    expect(html).toContain(`href="/equipe/agenda/${id}?barbeiro=${other}"`);
    expect(await cancelMetadata(props(id))).toEqual({
      title: "Cancelar agendamento: SAM Barber",
    });
    // The browser would count in another way, and a named field could reach the address
    const field = /<textarea[^>]*>/.exec(html)![0];
    expect(/maxlength|name=/i.test(field)).toBe(false);
    expect(field).toContain('autoComplete="off"');
    expect(personal.test(html)).toBe(false);
  });

  test("goes to the details in every other state", async () => {
    const id = await insert(own);
    as("admin");
    for (const status of ["completed", "no_show", "canceled_by_customer", "canceled_by_shop"]) {
      await setStatus(status);
      await expect(cancelPage(id, { barbeiro: other })).rejects.toThrow(
        `redirect /equipe/agenda/${id}?barbeiro=${other}`,
      );
      await expect(cancelPage(id, { barbeiro: "x" })).rejects.toThrow(/agenda\/[0-9a-f-]{36}$/);
    }
  });

  test("R75: of another barber is the same as unknown", async () => {
    const theirs = await insert(other);
    as("barber");
    for (const id of [theirs, randomUUID(), "x"]) {
      await expect(cancelPage(id)).rejects.toThrow("not-found");
      expect(await cancelMetadata(props(id))).toEqual({
        title: "Agendamento não encontrado: SAM Barber",
      });
    }
  });

  test("the reason is only in the details, as text", async () => {
    const id = await insert(own);
    await sql("update appointment set status = 'canceled_by_shop', cancel_reason = $1", [
      "Zyxmotivo <b>um</b>\nlinha dois",
    ]);
    for (const role of ["admin", "barber"] as const) {
      as(role);
      expect((await details(id)).includes("Zyxmotivo &lt;b&gt;um&lt;/b&gt;\nlinha dois")).toBe(
        true,
      );
      expect((await agenda()).includes("Zyxmotivo")).toBe(false);
    }
  });
});

describe("the time scale", () => {
  const at = (from: string, to: string) => ({
    startsAt: new Date(`2027-01-05T${from}:00-03:00`),
    endsAt: new Date(`${to === "24:00" ? "2027-01-06T00:00" : `2027-01-05T${to}`}:00-03:00`),
  });
  const barber = (periods: [string, string][], items: ReturnType<typeof at>[] = []) =>
    ({
      periods: periods.map(([start, end]) => ({ start, end })),
      appointments: items,
    }) as unknown as Parameters<typeof agendaScale>[0][number];

  test("goes from full hour to full hour, with the appointments outside the working hours", () => {
    expect(agendaScale([barber([["09:00", "20:00"]])])).toEqual({ firstHour: 9, lastHour: 20 });
    expect(agendaScale([barber([["09:30", "18:15"]]), barber([])])).toEqual({
      firstHour: 9,
      lastHour: 19,
    });
    expect(agendaScale([barber([["09:00", "18:00"]], [at("07:45", "08:00")])])).toEqual({
      firstHour: 7,
      lastHour: 18,
    });
    expect(agendaScale([barber([], [at("23:45", "24:00")])])).toEqual({
      firstHour: 23,
      lastHour: 24,
    });
    expect(agendaScale([barber([]), barber([])])).toBeNull();
  });

  test("place, size and now", () => {
    expect(placeOf(at("10:15", "10:45"))).toEqual({ from: 615, size: 30 });
    expect(placeOf(at("23:45", "24:00"))).toEqual({ from: 1425, size: 15 });
    expect(nowOn("2027-01-04", now)).toEqual({ time: "12:00", minute: 720 });
    expect(nowOn("2027-01-05", now)).toBeNull();
  });
});
