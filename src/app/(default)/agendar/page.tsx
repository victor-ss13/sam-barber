import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/components/Booking.module.scss";
import { BookingForm } from "@/components/BookingForm";
import { BookingNotice } from "@/components/BookingMemory";
import { BookingProgress } from "@/components/BookingProgress";
import { DayPicker } from "@/components/DayPicker";
import { ErrorMessage } from "@/components/ErrorMessage";
import { OptionForm } from "@/components/OptionForm";
import { TimePicker } from "@/components/TimePicker";
import { locales, rootLocale } from "@/i18n/locales";
import { weekdayOf } from "@/server/booking/calendar";
import { formatPhone, randomExamplePhone } from "@/server/booking/customer";
import { newLinkCode } from "@/server/booking/link-code";
import { formatShortPrice } from "@/server/catalog/money";
import { bookAction } from "./actions";
import { loadStep, readChoice, type Choices, type Step } from "./load-step";
import { groupTimes, openWeek } from "./week";

const { dict } = locales[rootLocale];
const text = dict.booking;

async function readUrl(searchParams: PageProps<"/agendar">["searchParams"]) {
  const { servico, barbeiro, dia, hora, passo } = await searchParams;
  const choices: Choices = {
    serviceId: readChoice(servico),
    barberId: readChoice(barbeiro),
    date: readChoice(dia),
    time: readChoice(hora),
    back: readChoice(passo),
  };
  return { step: await loadStep(choices), choices };
}

const url = (choices: Record<string, string>) => `/agendar?${new URLSearchParams(choices)}`;

export async function generateMetadata({ searchParams }: PageProps<"/agendar">): Promise<Metadata> {
  const { step } = await readUrl(searchParams);
  return { title: text.metaTitle(text.titles[step.step]) };
}

export default async function BookingPage({ searchParams }: PageProps<"/agendar">) {
  const { step, choices } = await readUrl(searchParams);
  const main = { id: "main", className: `container page ${styles.booking}` };
  if (step.step === 4) {
    return (
      <main {...main}>
        <CustomerStep {...step} />
      </main>
    );
  }

  return (
    <main {...main}>
      <BookingProgress current={step.step} total={4} label={text.progress(step.step, 4)} />
      {step.step === 1 ? null : (
        <Link
          href={
            step.step === 2
              ? url({ servico: step.service.id, passo: "1" })
              : url({ servico: step.service.id, barbeiro: step.barber.id, passo: "2" })
          }
          className="link-tap"
        >
          {text.back}
        </Link>
      )}
      <h1>{text.titles[step.step]}</h1>
      {step.step === 3 ? null : <BookingNotice step={step.step} />}
      {step.step === 1 ? <ServiceStep {...step} chosen={choices.serviceId} /> : null}
      {step.step === 2 ? <BarberStep {...step} chosen={choices.barberId} /> : null}
      {step.step === 3 ? <TimeStep {...step} asked={choices.date} chosen={choices.time} /> : null}
    </main>
  );
}

type Chosen = { chosen: string | undefined }; // marked again after "Voltar"

function ServiceStep({ services, unavailable, chosen }: Extract<Step, { step: 1 }> & Chosen) {
  const problem = unavailable ? text.serviceUnavailable : undefined;
  if (!services.length) return <EmptyList problem={problem} message={text.noServices} />;
  return (
    <OptionForm
      // Steps 1 and 2 use the same component in the same place: the key keeps their state apart
      key="servico"
      name="servico"
      chosen={chosen}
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

function BarberStep({
  service,
  barbers,
  unavailable,
  chosen,
}: Extract<Step, { step: 2 }> & Chosen) {
  const problem = unavailable ? text.barberUnavailable : undefined;
  if (!barbers.length) return <EmptyList problem={problem} message={text.noBarbers} />;
  return (
    <OptionForm
      key="barbeiro"
      name="barbeiro"
      chosen={chosen}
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
  lostTime,
  asked,
  chosen,
}: Extract<Step, { step: 3 }> & Chosen & { asked: string | undefined }) {
  const choices = { servico: service.id, barbeiro: barber.id };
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
      <BookingNotice step={3} />
    </>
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
          chosen={chosen}
          previous={{ ...choices, dia: selected.date }}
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

function CustomerStep({ service, barber, date, time, shortNotice }: Extract<Step, { step: 4 }>) {
  const choices = { servico: service.id, barbeiro: barber.id, dia: date, hora: time };
  return (
    <BookingForm
      key={Object.values(choices).join()} // another choice starts with its own price and notice
      action={bookAction}
      choices={choices}
      initial={{
        code: newLinkCode(),
        ...text.example, // R33
        phone: formatPhone(randomExamplePhone()), // R66
        email: "",
      }}
      summary={text.fullSummary(
        service.name,
        barber.name,
        text.longDate(weekdayOf(date), date),
        time,
      )}
      seen={{
        priceCents: service.priceCents,
        durationMinutes: service.durationMinutes,
        price: formatShortPrice(service.priceCents),
      }}
      shortNotice={shortNotice}
      backHref={url({ ...choices, passo: "3" })}
      labels={{
        ...text.customer,
        title: text.titles[4],
        progress: text.progress(4, 4),
        back: text.back,
        confirmation: text.confirmation,
      }}
    />
  );
}
