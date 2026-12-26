// The notices sent to the customers, for the admin (R30, R32, R76, R84). Read only.
import { and, desc, eq } from "drizzle-orm";
import type { Viewer } from "../auth/viewer";
import { appointment, barber, notification } from "../db/business-schema";
import { withoutDetails } from "../db/errors";
import { microsOf, pastCursor } from "./cursor";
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
      cursor: { micros: microsOf(notification.createdAt), id: notification.id },
    })
    .from(notification)
    .innerJoin(appointment, eq(appointment.id, notification.appointmentId))
    .innerJoin(barber, eq(barber.id, appointment.barberId))
    .where(
      and(
        failedOnly ? eq(notification.status, "failed") : undefined,
        // The WhatsApp and the e-mail of one booking have the same instant: the id decides
        pastCursor(notification.createdAt, notification.id, after),
      ),
    )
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
