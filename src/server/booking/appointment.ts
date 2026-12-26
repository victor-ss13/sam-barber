// Reading one appointment as its customer sees it. No personal data comes out of here.
import { eq, type SQL } from "drizzle-orm";
import { appointment, barber, notification, type AppointmentStatus } from "../db/business-schema";
import { withoutDetails } from "../db/errors";
import { cancelDeadline, isShortNotice, wallClock } from "./calendar";
import { hashLinkCode, isLinkCode } from "./link-code";
import type { Database, Reader } from "./offer";

export type PublicAppointment = {
  status: AppointmentStatus;
  serviceName: string; // R25: as it was at the booking
  priceCents: number;
  durationMinutes: number;
  barberName: string;
  startsAt: Date;
  date: string; // the same instant, on the clock of São Paulo
  time: string;
  channels: ("whatsapp" | "email")[]; // the notices of the booking
};

// "identity" is what tells a repeated submission from another one (R64). It stays in the server
async function readOne(db: Reader, which: SQL) {
  const rows = await db
    .select({
      identity: {
        barberId: appointment.barberId,
        serviceId: appointment.serviceId,
        startsAt: appointment.startsAt,
        phone: appointment.customerPhone,
      },
      status: appointment.status,
      serviceName: appointment.serviceName,
      priceCents: appointment.priceCents,
      endsAt: appointment.endsAt,
      barberName: barber.name,
      kind: notification.kind,
      channel: notification.channel,
    })
    .from(appointment)
    .innerJoin(barber, eq(barber.id, appointment.barberId))
    .leftJoin(notification, eq(notification.appointmentId, appointment.id))
    .where(which);
  if (!rows.length) return null;

  const [{ identity, endsAt, status, serviceName, priceCents, barberName }] = rows;
  const channels = rows.flatMap((row) =>
    row.kind === "booked" && row.channel ? [row.channel] : [],
  );
  const view: PublicAppointment = {
    status,
    serviceName,
    priceCents,
    durationMinutes: (endsAt.getTime() - identity.startsAt.getTime()) / 60_000,
    barberName,
    startsAt: identity.startsAt,
    ...wallClock(identity.startsAt),
    channels: channels.sort().reverse(), // WhatsApp first
  };
  return { identity, view };
}
export const readByHash = (db: Reader, hash: string) =>
  readOne(db, eq(appointment.cancelTokenHash, hash));
// Only for an id that this server just wrote or found: it is not a proof, as the code is
export const readById = async (db: Reader, id: string) =>
  (await readOne(db, eq(appointment.id, id)))?.view ?? null;

// R6 and R21: what the page says about canceling. null when there is nothing left to cancel.
// "today" is for the words: a deadline of another day has to say which one
export function cancelWindow({ status, startsAt }: PublicAppointment, now: Date) {
  if (status !== "scheduled") return null;
  return {
    open: !isShortNotice(startsAt, now),
    until: wallClock(cancelDeadline(startsAt)),
    today: wallClock(now).date,
  };
}

// Malformed and unknown codes have the same answer
export async function findAppointment(
  db: Database,
  code: string,
): Promise<PublicAppointment | null> {
  if (!isLinkCode(code)) return null;
  try {
    return (await readByHash(db, hashLinkCode(code)))?.view ?? null;
  } catch (error) {
    throw withoutDetails(error);
  }
}
