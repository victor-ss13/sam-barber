// Decides which step a visit to /agendar sees, from the choices in the address bar.
import { cache } from "react";
import {
  findFreeTimes,
  findOfferedService,
  listOfferedBarbers,
  listOfferedServices,
  type DayTimes,
  type OfferedBarber,
  type OfferedService,
} from "@/server/booking/offer";
import { getDb } from "@/server/db/client";

export type Step =
  | { step: 1; services: OfferedService[]; unavailable: boolean }
  | { step: 2; service: OfferedService; barbers: OfferedBarber[]; unavailable: boolean }
  | { step: 3; service: OfferedService; barber: OfferedBarber; days: DayTimes[] };

// Next gives a list when a parameter is repeated (?servico=a&servico=b). There is no right one to
// pick, so it becomes an empty text: a choice that was made and is not valid.
export const readChoice = (value: string | string[] | undefined) =>
  Array.isArray(value) ? "" : value;

// "unavailable": there was a choice for this step, and it is not offered (R61)
const serviceStep = async (unavailable: boolean): Promise<Step> => ({
  step: 1,
  services: await listOfferedServices(getDb()),
  unavailable,
});

// cache() lasts one request, like a scoped service in .NET: the title and the page share one
// answer, with one clock. It is not a cache between visits.
export const loadStep = cache(async (serviceId?: string, barberId?: string): Promise<Step> => {
  const now = new Date();
  const db = getDb();
  if (serviceId === undefined) return serviceStep(false);

  if (barberId !== undefined) {
    const result = await findFreeTimes(db, { serviceId, barberId, now });
    if (result.status === "found") {
      return { step: 3, service: result.service, barber: result.barber, days: result.days };
    }
    if (result.status === "service_unavailable") return serviceStep(true);
  }

  const [service, barbers] = await Promise.all([
    findOfferedService(db, serviceId),
    listOfferedBarbers(db),
  ]);
  if (!service) return serviceStep(true);
  return { step: 2, service, barbers, unavailable: barberId !== undefined };
});
