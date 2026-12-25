import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/components/Booking.module.scss";
import { BookingProgress } from "@/components/BookingProgress";
import { DayPicker } from "@/components/DayPicker";
import { ErrorMessage } from "@/components/ErrorMessage";
import { OptionForm } from "@/components/OptionForm";
import { TimePicker } from "@/components/TimePicker";
import { locales, rootLocale } from "@/i18n/locales";
import { weekdayOf } from "@/server/booking/calendar";
import { formatShortPrice } from "@/server/catalog/money";
import { loadStep, readChoice, type Step } from "./load-step";
import { groupTimes, openWeek } from "./week";

const { dict } = locales[rootLocale];
const text = dict.booking;

async function readUrl(searchParams: PageProps<"/agendar">["searchParams"]) {
  const { servico, barbeiro, dia } = await searchParams;
  return { step: await loadStep(readChoice(servico), readChoice(barbeiro)), day: readChoice(dia) };
}

const url = (choices: Record<string, string>) => `/agendar?${new URLSearchParams(choices)}`;

export async function generateMetadata({ searchParams }: PageProps<"/agendar">): Promise<Metadata> {
  const { step } = await readUrl(searchParams);
  return { title: text.metaTitle(text.titles[step.step]) };
}

export default async function BookingPage({ searchParams }: PageProps<"/agendar">) {
  const { step, day } = await readUrl(searchParams);

  return (
    <main id="main" className={`container page ${styles.booking}`}>
      <BookingProgress current={step.step} total={4} label={text.progress(step.step, 4)} />
      {step.step === 1 ? null : (
        <Link
          href={step.step === 2 ? "/agendar" : url({ servico: step.service.id })}
          className="link-tap"
        >
          {text.back}
        </Link>
      )}
      <h1>{text.titles[step.step]}</h1>
      {step.step === 1 ? <ServiceStep {...step} /> : null}
      {step.step === 2 ? <BarberStep {...step} /> : null}
      {step.step === 3 ? <TimeStep {...step} asked={day} /> : null}
    </main>
  );
}

function ServiceStep({ services, unavailable }: Extract<Step, { step: 1 }>) {
  const problem = unavailable ? text.serviceUnavailable : undefined;
  if (!services.length) return <EmptyList problem={problem} message={text.noServices} />;
  return (
    <OptionForm
      // Steps 1 and 2 use the same component in the same place: the key keeps their state apart
      key="servico"
      name="servico"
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

function BarberStep({ service, barbers, unavailable }: Extract<Step, { step: 2 }>) {
  const problem = unavailable ? text.barberUnavailable : undefined;
  if (!barbers.length) return <EmptyList problem={problem} message={text.noBarbers} />;
  return (
    <OptionForm
      key="barbeiro"
      name="barbeiro"
      previous={{ servico: service.id }}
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

function TimeStep({
  service,
  barber,
  days,
  asked,
}: Extract<Step, { step: 3 }> & { asked: string | undefined }) {
  const choices = { servico: service.id, barbeiro: barber.id };
  const week = openWeek(days, asked);
  const summary = (
    <p className={styles.summary}>
      {text.summary(
        service.name,
        barber.name,
        text.minutes(service.durationMinutes),
        formatShortPrice(service.priceCents),
      )}
    </p>
  );

  if (!week) {
    return (
      <>
        {summary}
        <div className={styles.notice}>
          <p>{text.noTimes(barber.name)}</p>
          <Link href={url({ servico: service.id })} className="link-tap">
            {text.otherBarber}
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
              href={url({ ...choices, dia: day ?? current })}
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
        choices={choices}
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
          legend={text.timeLegend(longDate(selected.date))}
          groups={groupTimes(selected.times).map(({ part, times }) => ({
            title: text.dayParts[part],
            times,
          }))}
        />
      ) : null}

      {/* Slice 4: "Continuar" takes the place of this notice */}
      <p className={styles.notice}>{text.notYet}</p>
    </>
  );
}
