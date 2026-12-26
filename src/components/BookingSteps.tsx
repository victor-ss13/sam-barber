// Steps of the choice: service, barber, day and time. One set for /agendar and for the booking by
// the staff, which change the address of the wizard and a few words.
import Link from "next/link";
import styles from "@/components/Booking.module.scss";
import { BookingNotice } from "@/components/BookingMemory";
import { DayPicker } from "@/components/DayPicker";
import { ErrorMessage } from "@/components/ErrorMessage";
import { OptionForm } from "@/components/OptionForm";
import { TimePicker } from "@/components/TimePicker";
import { groupTimes, openWeek } from "@/app/(default)/agendar/week";
import { locales, rootLocale } from "@/i18n/locales";
import { weekdayOf } from "@/server/booking/calendar";
import type { DayTimes, OfferedBarber, OfferedService } from "@/server/booking/offer";
import { formatShortPrice } from "@/server/catalog/money";

const text = locales[rootLocale].dict.booking;

type Wizard = {
  path: string;
  chosen?: string; // marked again after "Voltar", or coming from the agenda
  previous: Record<string, string>; // what goes on to the next step
};

export function ServiceStep({
  services,
  unavailable,
  path,
  chosen,
  previous,
  empty,
}: Wizard & { services: OfferedService[]; unavailable: boolean; empty: string }) {
  const problem = unavailable ? text.serviceUnavailable : undefined;
  if (!services.length) return <EmptyList problem={problem} message={empty} />;
  return (
    <OptionForm
      // Steps 1 and 2 use the same component in the same place: the key keeps their state apart
      key="servico"
      name="servico"
      path={path}
      chosen={chosen}
      previous={previous}
      problem={problem}
      labels={{ legend: text.serviceLegend, missing: text.chooseService, submit: text.next }}
      options={services.map((item) => ({
        value: item.id,
        content: (
          <>
            <span className={styles.info}>
              <span className={styles.serviceName}>{item.name}</span>
              <span className={styles.details}>{text.minutes(item.durationMinutes)}</span>
            </span>
            <span className={styles.price}>{formatShortPrice(item.priceCents)}</span>
          </>
        ),
      }))}
    />
  );
}

export function BarberStep({
  barbers,
  unavailable,
  path,
  chosen,
  previous,
  empty,
}: Wizard & { barbers: OfferedBarber[]; unavailable: boolean; empty: string }) {
  const problem = unavailable ? text.barberUnavailable : undefined;
  if (!barbers.length) return <EmptyList problem={problem} message={empty} />;
  return (
    <OptionForm
      key="barbeiro"
      name="barbeiro"
      path={path}
      chosen={chosen}
      previous={previous}
      problem={problem}
      labels={{ legend: text.barberLegend, missing: text.chooseBarber, submit: text.next }}
      options={barbers.map((item) => ({
        value: item.id,
        content: (
          <>
            <span className={styles.initial} aria-hidden="true">
              {[...item.name][0].toLocaleUpperCase("pt-BR")}
            </span>
            <span className={styles.info}>
              <span className={styles.barberName}>{item.name}</span>
              <span className={styles.details}>{text.workingDays(item.days)}</span>
            </span>
          </>
        ),
      }))}
    />
  );
}

function EmptyList({ problem, message }: { problem?: string; message: string }) {
  return (
    <>
      <ErrorMessage>{problem}</ErrorMessage>
      <p className={styles.notice}>{message}</p>
    </>
  );
}

export function TimeStep({
  service,
  barber,
  days,
  lostTime,
  asked,
  chosen,
  path,
  previous,
  step,
  empty,
}: Wizard & {
  service: OfferedService;
  barber: OfferedBarber;
  days: DayTimes[];
  lostTime: boolean;
  asked: string | undefined; // the day of the address
  step: number; // the one of BookingNotice
  empty: { message: string; link: string; href: string };
}) {
  const url = (more: Record<string, string>) =>
    `${path}?${new URLSearchParams({ ...previous, ...more })}`;
  const week = openWeek(days, asked);
  const summary = (
    <>
      <p className={styles.summary}>
        {text.summary(
          service.name,
          barber.name,
          text.minutes(service.durationMinutes),
          formatShortPrice(service.priceCents),
        )}
      </p>
      <BookingNotice step={step} />
    </>
  );

  if (!week) {
    return (
      <>
        {summary}
        <div className={styles.notice}>
          <p>{empty.message}</p>
          <Link href={empty.href} className="link-tap">
            {empty.link}
          </Link>
        </div>
      </>
    );
  }

  const { selected } = week;
  const longDate = (date: string) => text.longDate(weekdayOf(date), date);
  const current = selected?.date ?? asked ?? week.days[0].date;
  const weekLinks = [
    { label: text.previousWeek, day: week.previous },
    { label: text.nextWeek, day: week.next },
  ];

  return (
    <>
      {summary}
      <ErrorMessage>{week.problem ? text.dayProblems[week.problem] : undefined}</ErrorMessage>

      <div className={styles.weekBar}>
        <h2 className={styles.month}>{text.months(week.days[0].date, week.days.at(-1)!.date)}</h2>
        <nav aria-label={text.weeksLabel} className={styles.weekLinks}>
          {weekLinks.map(({ label, day }) => (
            // At the limits of R59 it stays a link, to this same week: if the element
            // disappeared, whoever uses the keyboard would lose the focus
            <Link
              key={label}
              href={url({ dia: day ?? current })}
              aria-disabled={day === null}
              replace
              scroll={false}
              prefetch={false}
              className="link-tap"
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>

      <DayPicker
        path={path}
        choices={previous}
        selected={selected?.date ?? null}
        labels={{ legend: text.dayLegend, noTimes: text.dayWithoutTimes, submit: text.showTimes }}
        days={week.days.map(({ date, times }) => ({
          date,
          weekday: text.weekdaysShort[weekdayOf(date)],
          number: Number(date.slice(8)),
          fullName: longDate(date),
          free: times.length > 0,
        }))}
      />

      {/* Says what changed to whoever does not see the new times */}
      <p role="status" className="sr-only">
        {selected ? text.timesFound(longDate(selected.date), selected.times.length) : ""}
      </p>
      {selected ? (
        <TimePicker
          key={selected.date} // another day starts with no time chosen
          path={path}
          chosen={chosen}
          previous={{ ...previous, dia: selected.date }}
          problem={lostTime && !week.problem ? text.timeUnavailable : undefined}
          labels={{
            legend: text.timeLegend(longDate(selected.date)),
            missing: text.chooseTime,
            submit: text.next,
          }}
          groups={groupTimes(selected.times).map(({ part, times }) => ({
            title: text.dayParts[part],
            times,
          }))}
        />
      ) : null}
    </>
  );
}
