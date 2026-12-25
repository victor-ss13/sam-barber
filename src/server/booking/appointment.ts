// Reading one appointment by the code of its link. No personal data comes out of here.
import { eq } from "drizzle-orm";
import { appointment, barber, notification, type AppointmentStatus } from "../db/business-schema";
import { withoutDetails } from "../db/errors";
import { wallClock } from "./calendar";
import { hashLinkCode, isLinkCode } from "./link-code";
import type { Database, Reader } from "./offer";

export type PublicAppointment = {
  status: AppointmentStatus;
  serviceName: string; // R25: as it was at the booking
  priceCents: number;
  durationMinutes: number;
  barberName: string;
  date: string;
  time: string;
  channels: ("whatsapp" | "email")[]; // the notices of the booking
};

// "identity" is what tells a repeated submission from another one (R64). It stays in the server
export async function readByHash(db: Reader, hash: string) {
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
    .where(eq(appointment.cancelTokenHash, hash));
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
    ...wallClock(identity.startsAt),
    channels: channels.sort().reverse(), // WhatsApp first
  };
  return { identity, view };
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
