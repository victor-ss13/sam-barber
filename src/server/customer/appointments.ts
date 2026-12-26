// The appointments that an access opens (R40, R42, R94, R96, R99). The phone or the account comes
// from the access, and it is in the WHERE of every read and of the lock. No name, phone or e-mail
// comes out of here.
import { and, asc, desc, eq, gt, inArray, lte, notInArray } from "drizzle-orm";
import { readById, type PublicAppointment } from "../booking/appointment";
import { cancelAsCustomer, type CancelResult } from "../booking/cancel";
import { wallClock } from "../booking/calendar";
import { microsOf, pastCursor } from "../booking/cursor";
import type { Database } from "../booking/offer";
import { appointment, barber, type AppointmentStatus } from "../db/business-schema";
import { withoutDetails } from "../db/errors";
import { isId } from "../input";
import { findAccess, type Access } from "./access";

export type CustomerItem = {
  id: string;
  serviceName: string;
  barberName: string;
  priceCents: number;
  date: string;
  time: string;
};
type NoAccess = { status: "no_access" }; // never opened, ended or expired
type NotFound = { status: "not_found" }; // R96: also the one of another phone

const ownedBy = (access: Access) =>
  access.kind === "account"
    ? eq(appointment.customerAccountId, access.accountId)
    : eq(appointment.customerPhone, access.phone);
// What may be opened and canceled: only the future ones (R40), whoever booked them
const openTo = (access: Access, now: Date) => and(ownedBy(access), gt(appointment.startsAt, now))!;

const itemColumns = {
  id: appointment.id,
  serviceName: appointment.serviceName,
  barberName: barber.name,
  priceCents: appointment.priceCents,
  startsAt: appointment.startsAt,
};
type Row = Omit<CustomerItem, "date" | "time"> & { startsAt: Date };
const itemOf = ({ startsAt, ...row }: Row) => ({ ...row, ...wallClock(startsAt) });

export async function listCustomerAppointments(
  db: Database,
  token: unknown,
  now: Date,
): Promise<NoAccess | { status: "found"; appointments: CustomerItem[] }> {
  const access = await findAccess(db, token, now);
  // Whoever has an account sees it by tabs, with listHistory()
  if (access?.kind !== "phone") return { status: "no_access" };
  try {
    const rows = await db
      .select(itemColumns)
      .from(appointment)
      .innerJoin(barber, eq(barber.id, appointment.barberId))
      .where(and(openTo(access, now), eq(appointment.status, "scheduled")))
      .orderBy(asc(appointment.startsAt));
    return { status: "found", appointments: rows.map(itemOf) };
  } catch (error) {
    throw withoutDetails(error);
  }
}

export const historyTabs = ["upcoming", "past", "canceled"] as const;
export type HistoryTab = (typeof historyTabs)[number];
export const historyPageSize = 20;

export type HistoryItem = CustomerItem & { status: AppointmentStatus };
export type HistoryResult =
  NoAccess | { status: "found"; items: HistoryItem[]; older: string | null };

const canceled: AppointmentStatus[] = ["canceled_by_customer", "canceled_by_shop"];

// R99
const ofTab = (tab: HistoryTab, now: Date) => {
  if (tab === "upcoming") {
    return and(eq(appointment.status, "scheduled"), gt(appointment.startsAt, now));
  }
  return tab === "past"
    ? and(notInArray(appointment.status, canceled), lte(appointment.startsAt, now))
    : inArray(appointment.status, canceled);
};

// One query per page, by the index of the account. The upcoming ones from the nearest, the others
// from the newest
export async function listHistory(
  db: Database,
  token: unknown,
  { tab, after }: { tab: HistoryTab; after?: unknown },
  now: Date,
): Promise<HistoryResult> {
  const access = await findAccess(db, token, now);
  if (access?.kind !== "account") return { status: "no_access" };
  const up = tab === "upcoming";
  try {
    const rows = await db
      .select({
        item: { ...itemColumns, status: appointment.status },
        micros: microsOf(appointment.startsAt),
      })
      .from(appointment)
      .innerJoin(barber, eq(barber.id, appointment.barberId))
      .where(
        and(
          ownedBy(access),
          ofTab(tab, now),
          pastCursor(appointment.startsAt, appointment.id, after, up),
        ),
      )
      .orderBy(
        up ? asc(appointment.startsAt) : desc(appointment.startsAt),
        up ? asc(appointment.id) : desc(appointment.id),
      )
      .limit(historyPageSize + 1); // one more, only to know whether there is another page
    const shown = rows.slice(0, historyPageSize);
    const last = shown.at(-1);
    return {
      status: "found",
      items: shown.map(({ item }) => ({ ...itemOf(item), status: item.status })),
      older: rows.length > historyPageSize && last ? `${last.micros}.${last.item.id}` : null,
    };
  } catch (error) {
    throw withoutDetails(error);
  }
}

// Also a canceled one, which the person has just canceled and still sees
export async function findCustomerAppointment(
  db: Database,
  token: unknown,
  id: string,
  now: Date,
): Promise<NoAccess | NotFound | { status: "found"; appointment: PublicAppointment }> {
  const access = await findAccess(db, token, now);
  if (!access) return { status: "no_access" };
  if (!isId(id)) return { status: "not_found" };
  try {
    const [mine] = await db
      .select({ id: appointment.id })
      .from(appointment)
      .where(
        and(
          eq(appointment.id, id),
          openTo(access, now),
          inArray(appointment.status, ["scheduled", "canceled_by_customer", "canceled_by_shop"]),
        ),
      );
    if (!mine) return { status: "not_found" };
    return { status: "found", appointment: (await readById(db, mine.id))! };
  } catch (error) {
    throw withoutDetails(error);
  }
}

export async function cancelWithAccess(
  db: Database,
  token: unknown,
  id: string,
  now: Date,
): Promise<NoAccess | CancelResult> {
  const access = await findAccess(db, token, now);
  if (!access) return { status: "no_access" };
  if (!isId(id)) return { status: "not_found" };
  return cancelAsCustomer(db, and(eq(appointment.id, id), openTo(access, now))!, now);
}
