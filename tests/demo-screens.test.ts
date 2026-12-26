// The screens of the public demo: the two entries of the home page, where each one lands, the
// header of the visitor and where an access that ended leads
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import StaffPage from "@/app/(default)/equipe/page";
import * as serviceActions from "@/app/(default)/equipe/servicos/actions";
import ServicesPage from "@/app/(default)/equipe/servicos/page";
import Home from "@/app/(default)/page";
import { pt } from "@/i18n/pt";
import { getPool } from "@/server/db/client";
import { createBarber } from "@/server/staff/barbers";
import { db, newService, sql, wipe } from "./booking-helpers";
import { createDemoUsers, removeDemoUsers } from "./demo-helpers";
import { createUser, post, signIn } from "./helpers";

const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));
vi.mock("next/navigation", () => {
  const stop = (what: string) => {
    throw new Error(what);
  };
  return {
    useRouter: () => ({}),
    redirect: (path: string) => stop(`redirect ${path}`),
    forbidden: () => stop("forbidden"),
    notFound: () => stop("not-found"),
  };
});

// A Sunday: nobody of the example works on it, nor on Monday
const sunday = new Date("2027-01-03T15:00:00Z");

beforeEach(async () => {
  process.env.DEMO_MODE = "on";
  incoming.headers = new Headers();
  await wipe();
  await removeDemoUsers();
});
afterEach(() => {
  vi.useRealTimers();
});
afterAll(async () => {
  delete process.env.DEMO_MODE;
  await wipe();
  await removeDemoUsers();
  await getPool().end();
});

const html = (node: unknown) =>
  renderToStaticMarkup(node as never)
    .replaceAll("&amp;", "&")
    .replaceAll("<!-- -->", "");
const home = async (visita?: string) =>
  html(await Home({ searchParams: Promise.resolve({ visita }) }));
const agenda = (params: Record<string, string> = {}) =>
  StaffPage({ searchParams: Promise.resolve(params) });

async function newBarber(name: string, weekdays: number[]) {
  const hours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    weekday,
    periods: weekdays.includes(weekday) ? [{ start: "09:00", end: "18:00" }] : [],
  }));
  const made = await createBarber(db, { name, hours });
  if (made.status !== "created") throw new Error(made.status);
  return made.id;
}

// The cookies the browser would send after entering
async function enter(role: "admin" | "barber") {
  const response = await post("/sign-in/demo", { role });
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  incoming.headers = new Headers({ cookie });
}

async function visitor(role: "admin" | "barber", weekdays = [2, 3, 4, 5, 6]) {
  await createDemoUsers(await newBarber("Caio", weekdays));
  await enter(role);
}

describe("R31: the entries of the home page", () => {
  test("R31: in the demo, one button for each role", async () => {
    const page = await home();
    expect(page).toContain(pt.demoEntry.line);
    expect(page).toContain(pt.demoEntry.admin);
    expect(page).toContain(pt.demoEntry.barber);
    expect(page).not.toContain(pt.demoEntry.ended);
  });

  test("R31: without the demo there is no entry, also with the address of an ended visit", async () => {
    delete process.env.DEMO_MODE;
    const page = await home("encerrada");
    expect(page).not.toContain(pt.demoEntry.line);
    expect(page).not.toContain(pt.demoEntry.admin);
    expect(page).not.toContain(pt.demoEntry.barber);
    expect(page).not.toContain(pt.demoEntry.ended);
  });

  test("R31: whoever just got in lands on the next day with someone working", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: sunday });
    await visitor("admin");
    await expect(agenda({ entrada: "1" })).rejects.toThrow("redirect /equipe?dia=2027-01-05");
  });

  test("R31: each barber lands on their own next day", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: sunday });
    await newBarber("Renato", [0]);
    await visitor("barber", [3]);
    await expect(agenda({ entrada: "1" })).rejects.toThrow("redirect /equipe?dia=2027-01-06");
  });

  test("R31: with someone working today, the agenda keeps the short address", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: sunday });
    await visitor("admin", [0]);
    await expect(agenda({ entrada: "1" })).rejects.toThrow(/^redirect \/equipe$/);
  });

  test("R31: for the real staff the address of the entry changes nothing", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: sunday });
    const real = await createUser("admin");
    incoming.headers = new Headers({ cookie: (await signIn(real.email)).cookie });
    const page = html(await agenda({ entrada: "1" }));
    expect(page).toContain(pt.staff.changePassword);
    expect(page).not.toContain(pt.staff.demoNote);
  });
});

describe("R106: the visitor knows who they are and when the visit ended", () => {
  test("R106: the header of the visitor, with the other role and no password", async () => {
    await visitor("admin");
    const page = html(await agenda());
    expect(page).toContain(pt.demoEntry.barber);
    expect(page).not.toContain(pt.demoEntry.admin);
    expect(page).toContain(pt.staff.demoNote);
    expect(page).not.toContain(pt.staff.changePassword);
  });

  test("R106: after two hours, the home page says that the visit ended", async () => {
    await visitor("admin");
    await sql("update session set created_at = now() - interval '121 minutes'");
    await expect(agenda()).rejects.toThrow("redirect /?visita=encerrada");
    expect(await home("encerrada")).toContain(pt.demoEntry.ended);
  });

  test("R106: also after the cleaning erased the session", async () => {
    await visitor("barber");
    await sql("delete from session");
    await expect(agenda()).rejects.toThrow("redirect /?visita=encerrada");
  });

  test("R106: the real staff still goes to the sign in, with or without a session", async () => {
    await expect(agenda()).rejects.toThrow("redirect /equipe/entrar");

    // Who visited the demo and afterwards signed in for real: the old mark is of another session
    await visitor("admin");
    const mark = incoming.headers.get("cookie")!.match(/sam-demo-visit=[^;]+/)![0];
    const real = await createUser("admin");
    const { cookie } = await signIn(real.email);
    incoming.headers = new Headers({ cookie: `${cookie}; ${mark}` });
    await sql("delete from session");
    await expect(agenda()).rejects.toThrow("redirect /equipe/entrar");
  });

  test("R105: without the demo, the old visit goes to the sign in like anyone", async () => {
    await visitor("admin");
    delete process.env.DEMO_MODE;
    await expect(agenda()).rejects.toThrow("redirect /equipe/entrar");
  });
});

describe("saving a service says so", () => {
  test("the list shows the message only after a save", async () => {
    const real = await createUser("admin");
    incoming.headers = new Headers({ cookie: (await signIn(real.email)).cookie });
    const id = await newService();
    const data = new FormData();
    for (const [key, value] of Object.entries({ name: "Barba", duration: "30", price: "35" })) {
      data.set(key, value);
    }
    const empty = { values: { name: "", duration: "", price: "" }, errors: {} };
    await expect(serviceActions.updateServiceAction(id, empty, data)).rejects.toThrow(
      /^redirect \/equipe\/servicos\?salvo=\d+$/,
    );

    const list = async (salvo?: string) =>
      html(await ServicesPage({ searchParams: Promise.resolve({ salvo }) }));
    expect(await list("1")).toContain(pt.services.saved);
    expect(await list()).not.toContain(pt.services.saved);
  });
});
