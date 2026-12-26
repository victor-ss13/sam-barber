// The home page: what it shows of the catalog and of the barbers, over a real database
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import Home from "@/app/(default)/page";
import { pt } from "@/i18n/pt";
import { setServiceActive } from "@/server/catalog/services";
import { getPool } from "@/server/db/client";
import { createBarber, setBarberActive } from "@/server/staff/barbers";
import { db, newService, sql, wipe } from "./booking-helpers";
import { createUser } from "./helpers";

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

beforeEach(wipe);
afterAll(async () => {
  await wipe();
  await getPool().end();
});

const page = async () => renderToStaticMarkup((await Home()) as never).replaceAll("&amp;", "&");
const hours = (...weekdays: number[]) =>
  [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    weekday,
    periods: weekdays.includes(weekday) ? [{ start: "09:00", end: "18:00" }] : [],
  }));
// Unlike newBarber(), which gives the same hours to every day
async function newBarber(name: string, week: ReturnType<typeof hours>) {
  const made = await createBarber(db, { name, hours: week });
  if (made.status !== "created") throw new Error(made.status);
  return made.id;
}

describe("R61: the home page shows only what is offered", () => {
  test("R61: each service is a row that opens the booking with it chosen", async () => {
    const id = await newService();
    const html = await page();
    expect(html).toContain(`href="/agendar?servico=${id}"`);
    expect(html).toContain("Corte");
    expect(html).toContain("R$\u00a050");
    expect(html).not.toContain(pt.home.noServices);
  });

  test("R61: a deactivated service is not shown, and without any the page says so", async () => {
    const id = await newService();
    await setServiceActive(db, id, false);
    const html = await page();
    expect(html).not.toContain(id);
    expect(html).not.toContain("Corte<");
    expect(html).toContain(pt.home.noServices);
  });

  test("R61: barbers with their days; a deactivated one and one without hours are not", async () => {
    await newBarber("Caio", hours(2, 3, 4, 5, 6));
    await newBarber("Téo", hours(1, 3, 5));
    const gone = await newBarber("Renato", hours(2));
    await setBarberActive(db, gone, false);
    await newBarber("Nestor", hours());
    const html = await page();
    expect(html).toContain("Terça a sábado");
    expect(html).toContain("Segunda, quarta e sexta");
    expect(html).not.toMatch(/Renato|Nestor/);
    expect(html).toContain('href="#barbeiros"');
  });

  test("R61: without a barber, neither the section nor its link", async () => {
    const html = await page();
    expect(html).not.toContain(pt.home.barbers);
    expect(html).not.toContain("#barbeiros");
  });

  test("R36: of a barber, only the name and the days: no id, user, e-mail or hours", async () => {
    const id = await newBarber("Caio", hours(2));
    const user = (await createUser("admin")).id;
    await sql(
      "update \"user\" set name = 'Conta Interna', email = 'interno@example.com' where id = $1",
      [user],
    );
    await sql("update barber set user_id = $1 where id = $2", [user, id]);
    const html = await page();
    await sql("update barber set user_id = null where id = $1", [id]);
    await sql('delete from "user" where id = $1', [user]);
    for (const private_ of [id, user, "interno@", "Conta Interna", "09:00", "18:00"]) {
      expect(html).not.toContain(private_);
    }
  });
});

describe("the fixed parts of the home page", () => {
  test("links to the sections, to the entrance and to the booking; no demo buttons", async () => {
    const html = await page();
    for (const href of ["#servicos", "#onde", "/entrar", "/agendar"]) {
      expect(html).toContain(`href="${href}"`);
    }
    expect(html).toContain(pt.home.footer);
    expect(html).not.toMatch(/Ver como/);
    expect(html).toContain('aria-hidden="true"');
  });
});
