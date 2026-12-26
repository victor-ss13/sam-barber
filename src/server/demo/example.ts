// R110: the example of the public demo. A pure function of the instant of the cleaning: it reads
// no database, and the same instant always gives the same data
import { createHash } from "node:crypto";
import { addDays, wallClock, weekdayOf } from "../booking/calendar";
import type { AppointmentStatus } from "../db/business-schema";

// Fixed ids: a form left open during the cleaning is still right afterwards
const fixedId = (block: string, n: number) =>
  `de${block}00000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const exampleServices = [
  { id: fixedId("1", 1), name: "Corte", durationMinutes: 30, priceCents: 5000 },
  { id: fixedId("1", 2), name: "Barba", durationMinutes: 30, priceCents: 3500 },
  { id: fixedId("1", 3), name: "Corte e barba", durationMinutes: 60, priceCents: 7500 },
  { id: fixedId("1", 4), name: "Sobrancelha", durationMinutes: 15, priceCents: 2000 },
];

// Caio is the barber of the demo (R106). The others have no access. Weekdays: 0 is Sunday
export const exampleBarbers = [
  { id: fixedId("2", 1), name: "Caio", weekdays: [2, 3, 4, 5, 6] },
  { id: fixedId("2", 2), name: "Renato", weekdays: [2, 3, 4, 5] },
  { id: fixedId("2", 3), name: "Téo", weekdays: [3, 4, 5, 6] },
];
const closingOn = (weekday: number) => (weekday === 6 ? "18:00" : "20:00");

// One day of one barber: when, and which service. Each leaves 12:00 to 13:00 free, and more, so
// that there is always a time to try
const dayPatterns: [string, number][][] = [
  [
    ["09:00", 0],
    ["10:00", 2],
    ["14:00", 1],
    ["15:30", 0],
    ["17:00", 3],
  ],
  [
    ["09:30", 2],
    ["11:00", 0],
    ["13:30", 0],
    ["16:00", 2],
  ],
  [
    ["10:00", 1],
    ["11:30", 3],
    ["14:30", 2],
    ["16:30", 0],
  ],
  [
    ["09:00", 0],
    ["13:00", 1],
    ["15:00", 0],
    ["17:15", 3],
  ],
  [
    ["09:15", 3],
    ["10:30", 0],
    ["14:00", 2],
  ],
];

const firstNames = [
  "Ana",
  "Bia",
  "Caco",
  "Duda",
  "Edu",
  "Fabi",
  "Guto",
  "Isa",
  "Juca",
  "Lia",
  "Manu",
  "Nando",
  "Pipa",
  "Rafa",
  "Tati",
];
const lastNames = ["Exemplo", "Modelo", "Teste", "Amostra", "Demonstração", "Fictício"];
const clients = firstNames.length * lastNames.length; // 90, inside the range of R110

// The phone and the name of a client go together. 0001 to 0090: never drawn for a visitor
function client(n: number) {
  const index = n % clients;
  const number = String(index + 1).padStart(4, "0");
  return {
    customerFirstName: firstNames[index % firstNames.length],
    customerLastName: lastNames[Math.floor(index / firstNames.length)],
    customerPhone: `1190000${number}`,
    customerEmail: index % 3 === 0 ? `cliente${number}@example.com` : null,
  };
}

// São Paulo has had no daylight saving since 2019
const instant = (date: string, time: string) => new Date(`${date}T${time}:00-03:00`);
const hours = (date: Date, count: number) => new Date(date.getTime() + count * 3_600_000);
const earlier = (a: Date, b: Date) => (a < b ? a : b);

type Actor = "customer" | "admin";
export type ExampleEvent = {
  appointmentId: string;
  fromStatus: AppointmentStatus | null;
  toStatus: AppointmentStatus;
  actor: Actor;
  createdAt: Date;
};
export type ExampleNotice = {
  appointmentId: string;
  channel: "whatsapp" | "email";
  kind: "booked" | "canceled";
  status: "simulated" | "failed";
  createdAt: Date;
};

// Past days: most were done. From the day of the cleaning on: scheduled
function statusOf(past: boolean, n: number): AppointmentStatus {
  if (past) {
    if (n === 4) return "scheduled"; // one left without a result
    if (n % 9 === 2) return "no_show";
    if (n % 11 === 5) return "canceled_by_customer";
    if (n % 13 === 6) return "canceled_by_shop";
    return "completed";
  }
  if (n % 17 === 8) return "canceled_by_customer";
  if (n % 23 === 11) return "canceled_by_shop";
  return "scheduled";
}

function appointmentsFor(today: string, now: Date) {
  const appointments = [];
  const events: ExampleEvent[] = [];
  const notices: ExampleNotice[] = [];
  let past = 0;
  let future = 0;
  let made = 0;
  for (let offset = -7; offset <= 13; offset++) {
    const date = addDays(today, offset);
    const weekday = weekdayOf(date);
    for (const [index, barber] of exampleBarbers.entries()) {
      if (!barber.weekdays.includes(weekday)) continue;
      // From the date itself, so that a day keeps its drawing from one cleaning to the next
      const day = Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
      for (const [time, serviceIndex] of dayPatterns[(day + index * 2) % dayPatterns.length]) {
        const service = exampleServices[serviceIndex];
        const n = offset < 0 ? past++ : future++;
        const number = made++;
        const status = statusOf(offset < 0, n);
        const startsAt = instant(date, time);
        const endsAt = new Date(startsAt.getTime() + service.durationMinutes * 60_000);
        const person = client(number);
        const channels = person.customerEmail
          ? (["whatsapp", "email"] as const)
          : (["whatsapp"] as const);

        // Booked some days before, and never after the cleaning
        const bookedAt = earlier(hours(startsAt, -72), hours(now, -24));
        const changedAt =
          status === "completed" || status === "no_show"
            ? endsAt
            : earlier(hours(bookedAt, 1), now);
        const id = fixedId("3", number + 1);
        const change = { appointmentId: id, toStatus: status, createdAt: changedAt };
        events.push({
          appointmentId: id,
          fromStatus: null,
          toStatus: "scheduled",
          actor: "customer",
          createdAt: bookedAt,
        });
        if (status !== "scheduled") {
          const actor = status === "canceled_by_customer" ? "customer" : "admin";
          events.push({ ...change, fromStatus: "scheduled", actor });
        }
        // As the system does: one notice per channel on booking, and on a cancel by the shop.
        // A few did not arrive, for the filter of "Avisos"
        const failed = offset >= 0 && n % 29 === 3;
        for (const [position, channel] of channels.entries()) {
          notices.push({
            appointmentId: id,
            channel,
            kind: "booked",
            status: failed && position === 0 ? "failed" : "simulated",
            createdAt: bookedAt,
          });
          if (status === "canceled_by_shop") {
            const canceled = { channel, kind: "canceled", status: "simulated" } as const;
            notices.push({ appointmentId: id, ...canceled, createdAt: changedAt });
          }
        }

        appointments.push({
          id,
          barberId: barber.id,
          serviceId: service.id,
          serviceName: service.name,
          priceCents: service.priceCents,
          startsAt,
          endsAt,
          status,
          ...person,
          // Not the hash of a link code: no address opens an appointment of the example
          cancelTokenHash: createHash("sha256").update(`example:${date}:${number}`).digest("hex"),
          cancelReason: status === "canceled_by_shop" ? "Imprevisto na barbearia." : null,
          createdAt: bookedAt,
        });
      }
    }
  }
  return { appointments, events, notices };
}

export function buildExample(now: Date) {
  const today = wallClock(now).date;
  const workingHours = exampleBarbers.flatMap((barber) =>
    barber.weekdays.map((weekday) => ({
      barberId: barber.id,
      weekday,
      position: 1,
      startsAt: "09:00",
      endsAt: closingOn(weekday),
    })),
  );
  // Three whole days of Téo, after the last appointment of the example
  const timeOff = {
    barberId: exampleBarbers[2].id,
    startsAt: instant(addDays(today, 20), "00:00"),
    endsAt: instant(addDays(today, 23), "00:00"),
  };
  return {
    services: exampleServices,
    barbers: exampleBarbers.map(({ id, name }) => ({ id, name })),
    workingHours,
    ...appointmentsFor(today, now),
    timeOff,
  };
}
