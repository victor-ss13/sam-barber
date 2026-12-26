// The time off and the appointments of its screens, in words. The pages and the actions use the
// same functions, so the list of the confirmation is written like the other one. No database
import { locales, rootLocale } from "@/i18n/locales";
import { addDays, wallClock, weekdayOf } from "@/server/booking/calendar";
import type { AffectedAppointment } from "@/server/booking/time-off";

const { agenda, timeOff: text } = locales[rootLocale].dict;

export const fullDay = (date: string) => agenda.fullDate(weekdayOf(date), date);

export const periodText = (startsAt: Date, endsAt: Date) =>
  wallPeriodText(wallClock(startsAt), wallClock(endsAt));

type Moment = { date: string; time: string };
export function wallPeriodText(from: Moment, to: Moment) {
  // Only whole days start and end at midnight: a part of a day ends at 23:45 at most
  if (to.time !== "00:00") return text.partOfDay(fullDay(from.date), from.time, to.time);
  const last = addDays(to.date, -1);
  return last === from.date
    ? text.wholeDay(fullDay(from.date))
    : text.wholeDays(fullDay(from.date), fullDay(last));
}

export type AppointmentLine = {
  id: string;
  when: string;
  serviceName: string;
  customer: { shown: string; spoken: string }; // R76
};

export function appointmentLine(item: AffectedAppointment): AppointmentLine {
  const { date, time } = wallClock(item.startsAt);
  const { firstWord, lastInitial, masked } = item.customer;
  return {
    id: item.id,
    when: `${fullDay(date)}, ${time}`,
    serviceName: item.serviceName,
    customer: { shown: masked, spoken: agenda.hiddenName(firstWord, lastInitial) },
  };
}
