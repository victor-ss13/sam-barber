// R107: what the visitor of the demo can do. One table with every page and action of the staff
// area, each called by the four kinds of people who can be signed in to it
import { readdirSync, readFileSync } from "node:fs";
import { inspect } from "node:util";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as agendaActions from "@/app/(default)/equipe/agenda/actions";
import * as bookingActions from "@/app/(default)/equipe/agenda/novo/actions";
import * as timeOffActions from "@/app/(default)/equipe/barbeiros/[id]/folgas/actions";
import * as barberActions from "@/app/(default)/equipe/barbeiros/actions";
import * as serviceActions from "@/app/(default)/equipe/servicos/actions";
import { book } from "@/server/booking/book";
import { getPool } from "@/server/db/client";
import { createBarberAccess } from "@/server/staff/barber-access";
import { db, newBarber, newService, now, phone, request, sql, wipe } from "./booking-helpers";
import { createDemoUsers, removeDemoUsers } from "./demo-helpers";
import { createUser, post, signIn } from "./helpers";

const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));
vi.mock("next/navigation", () => {
  const stop = (what: string) => {
    throw new Error(what);
  };
  return {
    useRouter: () => ({}),
    usePathname: () => "/equipe",
    useSearchParams: () => new URLSearchParams(),
    RedirectType: { replace: "replace" },
    redirect: (path: string) => stop(`redirect ${path}`),
    forbidden: () => stop("forbidden"),
    notFound: () => stop("not-found"),
  };
});

const staffArea = "src/app/(default)/equipe";
const filesOfTheArea = () =>
  readdirSync(staffArea, { recursive: true, encoding: "utf-8" })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => /\.tsx?$/.test(file));

type Fixture = {
  serviceId: string;
  // The barber of who is signed in, when it is a barber: its appointment is this one
  barberId: string;
  appointmentId: string;
  timeOffId: string;
  // A barber with an access, not the one signed in
  otherId: string;
};
let fixture: Fixture;

type Person = "visitor admin" | "visitor barber" | "admin" | "barber";
const people: Person[] = ["visitor admin", "visitor barber", "admin", "barber"];

async function signInAs(person: Person) {
  let barberId: string;
  if (person.startsWith("visitor")) {
    barberId = await newBarber("Caio");
    await createDemoUsers(barberId);
    const response = await post("/sign-in/demo", { role: person.slice("visitor ".length) });
    const cookie = response.headers.getSetCookie()[0].split(";")[0];
    incoming.headers = new Headers({ cookie });
  } else {
    const user = await createUser(person as "admin" | "barber");
    barberId = user.barberId || (await newBarber("Caio"));
    if (user.barberId) {
      await sql(
        `insert into working_hours (barber_id, weekday, position, starts_at, ends_at)
         select $1, d, 1, '09:00', '18:00' from generate_series(0, 6) as d`,
        [barberId],
      );
    }
    incoming.headers = new Headers({ cookie: (await signIn(user.email)).cookie });
  }

  const serviceId = await newService();
  const otherId = await newBarber("Renato");
  await createBarberAccess(db, async () => "hash", otherId, "renato@example.test");
  const input = request({ serviceId, barberId, customer: { phone: phone(7) } });
  const booked = await book(db, input, now);
  if (booked.status !== "booked") throw new Error(booked.status);
  const appointment = await sql("select id from appointment");
  const timeOff = await sql(
    `insert into time_off (barber_id, starts_at, ends_at)
     values ($1, '2027-02-01T12:00:00Z', '2027-02-02T12:00:00Z') returning id`,
    [barberId],
  );
  fixture = {
    serviceId,
    barberId,
    otherId,
    appointmentId: appointment.rows[0].id,
    timeOffId: timeOff.rows[0].id,
  };
}

const stored = async () => {
  const tables = [
    "appointment",
    "appointment_event",
    "notification",
    "service",
    "barber",
    "working_hours",
    "time_off",
    "account",
    '"user"',
  ];
  const rows = [];
  for (const table of tables) rows.push((await sql(`select * from ${table} order by 1, 2`)).rows);
  return inspect(rows, { depth: null });
};

const params = (id?: string) => ({
  params: Promise.resolve({ id: id ?? "" }),
  searchParams: Promise.resolve({}),
});
type Page = (props: unknown) => Promise<ReactNode>;
const page = async (path: string, id?: () => string) => {
  const found = (await import(`../${staffArea}/${path}`)) as { default: Page };
  return found.default(params(id?.()));
};
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const serviceForm = () => form({ name: "Barba", duration: "30", price: "35" });
const barberForm = () => form({ name: "Novo nome", shifts: "1" });

// Who gets in. "U" uses or sees it, "-" is refused
type Row = [string, string, () => Promise<unknown>];
const everyone = "UUUU";
const admins = "U-U-";
const onlyReal = "--UU";
const onlyRealAdmin = "--U-";

const pages: Row[] = [
  ["page.tsx", everyone, () => page("page")],
  ["agenda/[id]/page.tsx", everyone, () => page("agenda/[id]/page", () => fixture.appointmentId)],
  [
    "agenda/[id]/cancelar/page.tsx",
    everyone,
    () => page("agenda/[id]/cancelar/page", () => fixture.appointmentId),
  ],
  ["agenda/novo/page.tsx", everyone, () => page("agenda/novo/page")],
  ["avisos/page.tsx", admins, () => page("avisos/page")],
  ["barbeiros/page.tsx", admins, () => page("barbeiros/page")],
  ["barbeiros/[id]/page.tsx", admins, () => page("barbeiros/[id]/page", () => fixture.otherId)],
  [
    "barbeiros/[id]/folgas/nova/page.tsx",
    admins,
    () => page("barbeiros/[id]/folgas/nova/page", () => fixture.otherId),
  ],
  ["barbeiros/novo/page.tsx", onlyRealAdmin, () => page("barbeiros/novo/page")],
  ["servicos/page.tsx", admins, () => page("servicos/page")],
  ["servicos/[id]/page.tsx", admins, () => page("servicos/[id]/page", () => fixture.serviceId)],
  ["servicos/novo/page.tsx", onlyRealAdmin, () => page("servicos/novo/page")],
  ["senha/page.tsx", onlyReal, () => page("senha/page")],
];

const off = { kind: "days", firstDay: "2027-03-01", lastDay: "2027-03-02" };
const actions: Row[] = [
  ["completeAction", everyone, () => agendaActions.completeAction(fixture.appointmentId)],
  ["noShowAction", everyone, () => agendaActions.noShowAction(fixture.appointmentId)],
  ["correctAction", admins, () => agendaActions.correctAction(fixture.appointmentId, "no_show")],
  ["cancelAction", everyone, () => agendaActions.cancelAction(fixture.appointmentId, "Motivo")],
  ["staffBookAction", everyone, () => bookingActions.staffBookAction(new FormData())],
  ["previewTimeOffAction", admins, () => timeOffActions.previewTimeOffAction(fixture.otherId, off)],
  [
    "createTimeOffAction",
    admins,
    () => timeOffActions.createTimeOffAction(fixture.otherId, off, []),
  ],
  [
    "removeTimeOffAction",
    admins,
    () => timeOffActions.removeTimeOffAction(fixture.barberId, fixture.timeOffId),
  ],
  [
    "createServiceAction",
    onlyRealAdmin,
    () => serviceActions.createServiceAction({} as never, serviceForm()),
  ],
  [
    "updateServiceAction",
    onlyRealAdmin,
    () => serviceActions.updateServiceAction(fixture.serviceId, {} as never, serviceForm()),
  ],
  [
    "setServiceActiveAction",
    onlyRealAdmin,
    () => serviceActions.setServiceActiveAction(fixture.serviceId, false),
  ],
  [
    "createBarberAction",
    onlyRealAdmin,
    () => barberActions.createBarberAction({} as never, barberForm()),
  ],
  [
    "updateBarberAction",
    onlyRealAdmin,
    () => barberActions.updateBarberAction(fixture.otherId, {} as never, barberForm()),
  ],
  [
    "setBarberActiveAction",
    onlyRealAdmin,
    () => barberActions.setBarberActiveAction(fixture.otherId, false),
  ],
  [
    "createAccessAction",
    onlyRealAdmin,
    () => barberActions.createAccessAction(fixture.barberId, form({ email: "x@example.test" })),
  ],
  [
    "changeEmailAction",
    onlyRealAdmin,
    () => barberActions.changeEmailAction(fixture.otherId, form({ email: "y@example.test" })),
  ],
  ["newPasswordAction", onlyRealAdmin, () => barberActions.newPasswordAction(fixture.otherId)],
];

// "redirect /equipe/entrar" counts as refused too: nobody of this table is anonymous
async function answerOf(call: () => Promise<unknown>) {
  try {
    await call();
    return "U";
  } catch (error) {
    const { message } = error as Error;
    if (message === "forbidden" || message === "redirect /equipe/entrar") return "-";
    // What Next does after the check let the person through
    if (message === "not-found" || message.startsWith("redirect ")) return "U";
    throw error;
  }
}

const logged: string[] = [];
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now });
  vi.stubEnv("DEMO_MODE", "on");
  logged.length = 0;
  vi.spyOn(console, "log").mockImplementation((line) => void logged.push(String(line)));
  vi.spyOn(console, "warn").mockImplementation((line) => void logged.push(String(line)));
  incoming.headers = new Headers();
  await wipe();
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await removeDemoUsers();
});
afterAll(async () => {
  await wipe();
  await getPool().end();
});

describe("R107: every page and action of the staff area is in the table", () => {
  test("R107: the pages", () => {
    const found = filesOfTheArea().filter((file) => file.endsWith("page.tsx"));

    // entrar is the only page without a check: it is where one gets the access
    expect(found.filter((file) => file !== "entrar/page.tsx").sort()).toEqual(
      pages.map(([name]) => name).sort(),
    );
  });

  test("R107: the actions", () => {
    const servers = filesOfTheArea().filter((file) =>
      readFileSync(`${staffArea}/${file}`, "utf-8").match(/^\s*"use server";/m),
    );
    const exported = [
      agendaActions,
      bookingActions,
      timeOffActions,
      barberActions,
      serviceActions,
    ].flatMap((module) => Object.keys(module));

    expect(servers).toHaveLength(5);
    expect(exported.sort()).toEqual(actions.map(([name]) => name).sort());
  });
});

describe("R107: who gets into each page and action", () => {
  test.each(pages)("R107: %s is %s", async (_name, expected, call) => {
    let found = "";
    for (const person of people) {
      await wipe();
      await signInAs(person);
      found += await answerOf(call);
    }

    expect(found).toBe(expected);
  });

  test.each(actions)(
    "R107: %s is %s, and refused writes nothing",
    async (_name, expected, call) => {
      let found = "";
      for (const person of people) {
        await wipe();
        await signInAs(person);
        const before = await stored();
        logged.length = 0;
        const answer = await answerOf(call);
        found += answer;
        if (answer === "-") {
          expect((await stored()) === before).toBe(true);
          // Only the route and the result
          expect(logged.map((line) => Object.keys(JSON.parse(line)).sort())).toEqual([
            ["level", "requestId", "result", "route", "time"],
          ]);
        }
      }

      expect(found).toBe(expected);
    },
  );
});

describe("R107: what the visitor only sees", () => {
  const text = async (call: () => Promise<unknown>) =>
    renderToStaticMarkup((await call()) as ReactNode);

  test.each([
    "barbeiros/[id]/page.tsx",
    "barbeiros/page.tsx",
    "servicos/[id]/page.tsx",
    "servicos/page.tsx",
  ])("R107: %s has the line and no way to change", async (name) => {
    await signInAs("visitor admin");
    const [, , call] = pages.find(([file]) => file === name)!;

    const html = await text(call);

    expect(html).toContain("Na demonstração, os cadastros são só para ver.");
    expect(html).not.toContain('/novo"');
    expect(html).not.toContain("renato@example.test");
    if (name.startsWith("servicos")) expect(html).not.toMatch(/<input|<form/);
    else expect(html).not.toMatch(/name="name"|name="email"|Desativar|Gerar nova senha/);
  });

  test("R107: the hours of a barber are text", async () => {
    await signInAs("visitor admin");
    const [, , call] = pages.find(([file]) => file === "barbeiros/[id]/page.tsx")!;

    expect(await text(call)).toContain("<dt>Segunda</dt><dd>09:00 às 18:00</dd>");
  });
});
