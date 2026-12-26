// The notices sent to the customers, for the admin (R30, R32, R76, R84). Read only.
import { and, desc, eq, sql } from "drizzle-orm";
import type { Viewer } from "../auth/viewer";
import { appointment, barber, notification } from "../db/business-schema";
import { withoutDetails } from "../db/errors";
import { maskName, type MaskedName } from "./mask";
import type { Database } from "./offer";

const pageSize = 50;

export type Notice = {
  createdAt: Date;
  kind: "booked" | "canceled";
  channel: "whatsapp" | "email";
  status: "simulated" | "sent" | "failed";
  appointmentId: string;
  serviceName: string; // R25: as it was at the booking
  barberName: string;
  startsAt: Date;
  customer: MaskedName;
};
export type NoticesPage = {
  notices: Notice[];
  older: string | null; // the cursor of the next page, or null in the last one
};
export type NoticesResult = { status: "not_allowed" } | ({ status: "found" } & NoticesPage);

// "<microseconds since 1970>.<id>" of the last notice shown. Not a Date, which only goes down to
// the millisecond: the comparison would repeat or skip notices. 16 digits always fit a timestamp
const cursorFormat = /^(\d{1,16})\.([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;
const micros = sql<string>`(extract(epoch from ${notification.createdAt}) * 1000000)::bigint::text`;

// The WhatsApp and the e-mail of one booking have the same instant, so the id decides between them,
// here and in the order. "after" comes from the address bar: anything malformed is the first page
const readCursor = (after: unknown) =>
  typeof after === "string" ? cursorFormat.exec(after) : null;
// For the screen: a page that is not the first one says other words when it is empty
export const isNoticeCursor = (after: unknown) => readCursor(after) !== null;

function olderThan(after: unknown) {
  const cursor = readCursor(after);
  if (!cursor) return undefined;
  const instant = sql`timestamptz 'epoch' + ${cursor[1]}::bigint * interval '1 microsecond'`;
  return sql`(${notification.createdAt}, ${notification.id}) < (${instant}, ${cursor[2]}::uuid)`;
}

// Instead of an offset, the page starts after the last notice seen: one that arrives in the
// meantime goes to the top, and moves nothing. One query, whatever the number of notices.
const noticesQuery = (
  db: Database,
  { failedOnly, after }: { failedOnly: boolean; after?: unknown },
) =>
  db
    // Phone, e-mail, reason and hash are not here, so they are not even read
    .select({
      notice: {
        createdAt: notification.createdAt,
        kind: notification.kind,
        channel: notification.channel,
        status: notification.status,
        appointmentId: notification.appointmentId,
        serviceName: appointment.serviceName,
        barberName: barber.name,
        startsAt: appointment.startsAt,
      },
      name: { first: appointment.customerFirstName, last: appointment.customerLastName },
      cursor: { micros, id: notification.id },
    })
    .from(notification)
    .innerJoin(appointment, eq(appointment.id, notification.appointmentId))
    .innerJoin(barber, eq(barber.id, appointment.barberId))
    .where(and(failedOnly ? eq(notification.status, "failed") : undefined, olderThan(after)))
    .orderBy(desc(notification.createdAt), desc(notification.id))
    .limit(pageSize + 1); // one more, only to know whether there is another page

export async function listNotices(
  db: Database,
  viewer: Viewer,
  options: { failedOnly: boolean; after?: unknown },
): Promise<NoticesResult> {
  if (viewer.role !== "admin") return { status: "not_allowed" };
  try {
    const rows = await noticesQuery(db, options);
    const shown = rows.slice(0, pageSize);
    const last = shown.at(-1);
    return {
      status: "found",
      notices: shown.map(({ notice, name }) => ({
        ...notice,
        customer: maskName(name.first, name.last),
      })),
      older: rows.length > pageSize && last ? `${last.cursor.micros}.${last.cursor.id}` : null,
    };
  } catch (error) {
    throw withoutDetails(error);
  }
}
