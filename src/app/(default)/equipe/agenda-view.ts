// Where each appointment goes on the time scale, and the addresses of the agenda. No JSX and no
// database: the working hours and the appointments were already read
import type { AgendaBarber, AgendaItem } from "@/server/booking/agenda";
import { wallClock } from "@/server/booking/calendar";

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

// In minutes from 00:00 in São Paulo. The size comes from the instants, so that an end at 24:00
// is not read as 00:00
export function placeOf({ startsAt, endsAt }: Pick<AgendaItem, "startsAt" | "endsAt">) {
  const from = minutesOf(wallClock(startsAt).time);
  return { from, size: (endsAt.getTime() - startsAt.getTime()) / 60_000 };
}

export const isAllDay = ({ start, end }: { start: string; end: string }) =>
  start === "00:00" && end === "24:00";

// A time off on the scale of the day, in minutes. A whole day fills what the scale has, so that
// it does not stretch it to 24 hours
export function placeOfTimeOff(
  { start, end }: { start: string; end: string },
  scale: { firstHour: number; lastHour: number } | null,
) {
  const from = Math.max(minutesOf(start), (scale?.firstHour ?? 0) * 60);
  const to = Math.min(minutesOf(end), (scale?.lastHour ?? 24) * 60);
  return { from, size: Math.max(to - from, 0) };
}

// From the full hour before the first working hours or appointment to the full hour after the
// last one. null when nobody works and nothing is booked
type Scaled = Pick<AgendaBarber, "periods" | "appointments"> & Partial<AgendaBarber>;
export function agendaScale(barbers: Scaled[]) {
  const spans = barbers.flatMap(({ periods, appointments, timeOff = [] }) => [
    ...[...periods, ...timeOff.filter((off) => !isAllDay(off))].map(({ start, end }) => [
      minutesOf(start),
      minutesOf(end),
    ]),
    ...appointments.map(placeOf).map(({ from, size }) => [from, from + size]),
  ]);
  if (!spans.length) return null;
  return {
    firstHour: Math.floor(Math.min(...spans.map(([start]) => start)) / 60),
    lastHour: Math.ceil(Math.max(...spans.map(([, end]) => end)) / 60),
  };
}

// The minute of "now", only when the day on the screen is today
export function nowOn(date: string, now: Date) {
  const clock = wallClock(now);
  return clock.date === date ? { time: clock.time, minute: minutesOf(clock.time) } : null;
}

// The admin's choice of barber. An unknown one, or one that is not in this day, opens the first
export const chosenBarber = (barbers: AgendaBarber[], param: string | string[] | undefined) =>
  barbers.find(({ id }) => id === param) ?? barbers[0];

// Only a date and the id of a barber: nothing about a customer goes into an address
export function agendaHref(date: string | null, barberId?: string) {
  const query = new URLSearchParams();
  if (date) query.set("dia", date);
  if (barberId) query.set("barbeiro", barberId);
  return query.size ? `/equipe?${query}` : "/equipe";
}
const withBarber = (path: string, barberId?: string) =>
  barberId ? `${path}?barbeiro=${barberId}` : path;
export const detailsHref = (id: string, barberId?: string) =>
  withBarber(`/equipe/agenda/${id}`, barberId);
export const cancelHref = (id: string, barberId?: string) =>
  withBarber(`/equipe/agenda/${id}/cancelar`, barberId);

// The choices of the booking by the staff: ids, a date and a time, nothing about a customer
export const newBookingHref = (choices: Record<string, string> = {}) => {
  const query = new URLSearchParams(choices);
  return query.size ? `/equipe/agenda/novo?${query}` : "/equipe/agenda/novo";
};
