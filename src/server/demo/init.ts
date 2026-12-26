// R112: a person prepares a database for the demo, by typing its name. The first load included
import { count, eq, ne, or } from "drizzle-orm";
import type { Database } from "../booking/offer";
import { appointment, barber, customerAccount } from "../db/business-schema";
import { user } from "../db/schema";
import { isDemoMode } from "../env";
import { resetDemo } from "./reset";

export type InitResult = "done" | "demo_off" | "not_interactive" | "name_differs";

type Terminal = {
  interactive: boolean;
  print: (line: string) => void;
  ask: (question: string) => Promise<string>;
};

export async function initDemo(
  db: Database,
  databaseUrl: string,
  terminal: Terminal,
  now: Date,
): Promise<InitResult> {
  if (!isDemoMode()) return "demo_off";
  if (!terminal.interactive) return "not_interactive";

  // Never the user or the password of the address
  const { host, pathname } = new URL(databaseUrl);
  const name = decodeURIComponent(pathname.slice(1));
  const [[appointments], [barbers], [staff], [customers]] = await Promise.all([
    db.select({ n: count() }).from(appointment),
    db.select({ n: count() }).from(barber),
    db
      .select({ n: count() })
      .from(user)
      .where(or(ne(user.role, "admin"), eq(user.demo, true))),
    db.select({ n: count() }).from(customerAccount),
  ]);
  terminal.print(`Server: ${host}`);
  terminal.print(`Database: ${name}`);
  terminal.print(
    `This erases ${appointments.n} appointments, ${barbers.n} barbers, ` +
      `${staff.n + customers.n} accounts (all but the real admins), and every other record.`,
  );
  const typed = await terminal.ask("Type the name of the database to continue: ");
  if (typed !== name) return "name_differs";

  await resetDemo(db, now, { prepare: true });
  return "done";
}
