// Decides which step a visit to /agendar sees, from the choices in the address bar.
import { cache } from "react";
import {
  findChosenTime,
  findFreeTimes,
  findOfferedService,
  listOfferedBarbers,
  listOfferedServices,
  type ChosenTimeResult,
  type Database,
  type DayTimes,
  type FreeTimesResult,
  type OfferedBarber,
  type OfferedService,
} from "@/server/booking/offer";
import { getDb } from "@/server/db/client";

export type Step =
  | { step: 1; services: OfferedService[]; unavailable: boolean }
  | { step: 2; service: OfferedService; barbers: OfferedBarber[]; unavailable: boolean }
  | { step: 3; service: OfferedService; barber: OfferedBarber; days: DayTimes[]; lostTime: boolean }
  | {
      step: 4;
      service: OfferedService;
      barber: OfferedBarber;
      date: string;
      time: string;
      shortNotice: boolean; // R20
    };

export type Choices = {
  serviceId?: string;
  barberId?: string;
  date?: string;
  time?: string;
  // "Voltar" keeps the choices in the URL, to show them marked, and asks for an earlier step
  back?: string;
};

// Next gives a list when a parameter is repeated (?servico=a&servico=b). There is no right one to
// pick, so it becomes an empty text: a choice that was made and is not valid.
export const readChoice = (value: string | string[] | undefined) =>
  Array.isArray(value) ? "" : value;

type Choice = { serviceId: string; barberId: string; now: Date };
// Where the customer and the staff differ: who may ask for the times of which barber
export type Finders = {
  free: (choice: Choice) => Promise<FreeTimesResult>;
  chosen: (choice: Choice & { date: string; time: string }) => Promise<ChosenTimeResult>;
};

export async function decideStep(
  db: Database,
  { serviceId, barberId, date, time, back }: Choices,
  now: Date,
  find: Finders,
): Promise<Step> {
  // "unavailable": there was a choice for this step, and it is not offered (R61)
  const serviceStep = async (unavailable: boolean): Promise<Step> => ({
    step: 1,
    services: await listOfferedServices(db),
    unavailable,
  });
  if (serviceId === undefined || back === "1") return serviceStep(false);

  if (barberId !== undefined && back !== "2") {
    const choice = { serviceId, barberId, now };
    const result =
      time === undefined || back === "3"
        ? await find.free(choice)
        : await find.chosen({ ...choice, date: date ?? "", time });
    if (result.status === "service_unavailable") return serviceStep(true);
    if (result.status !== "barber_unavailable") {
      const { service, barber } = result;
      if ("shortNotice" in result) {
        return {
          step: 4,
          service,
          barber,
          date: date!,
          time: time!,
          shortNotice: result.shortNotice,
        };
      }
      const lostTime = result.status === "time_unavailable";
      return { step: 3, service, barber, days: result.days, lostTime };
    }
  }

  const [service, barbers] = await Promise.all([
    findOfferedService(db, serviceId),
    listOfferedBarbers(db),
  ]);
  if (!service) return serviceStep(true);
  return { step: 2, service, barbers, unavailable: barberId !== undefined && back !== "2" };
}

// cache() lasts one request, like a scoped service in .NET: the title and the page share one
// answer, with one clock. It is not a cache between visits.
const loadCached = cache(
  (serviceId?: string, barberId?: string, date?: string, time?: string, back?: string) => {
    const db = getDb();
    return decideStep(db, { serviceId, barberId, date, time, back }, new Date(), {
      free: (choice) => findFreeTimes(db, choice),
      chosen: (choice) => findChosenTime(db, choice),
    });
  },
);

// cache() compares arguments one by one, and a new object is never equal to another
export const loadStep = ({ serviceId, barberId, date, time, back }: Choices = {}) =>
  loadCached(serviceId, barberId, date, time, back);
