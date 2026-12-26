import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppointmentNews } from "@/components/AppointmentNews";
import styles from "@/components/Agenda.module.scss";
import { AppointmentStatus } from "@/components/AppointmentStatus";
import bookingStyles from "@/components/Booking.module.scss";
import { Masked } from "@/components/Masked";
import { RefreshOnReturn } from "@/components/RefreshOnReturn";
import { ResultButtons, type ResultChoice } from "@/components/ResultButtons";
import { StaffHeader } from "@/components/StaffHeader";
import { locales, rootLocale } from "@/i18n/locales";
import { wallClock, weekdayOf } from "@/server/booking/calendar";
import { staffOptions } from "@/server/booking/change-status";
import { formatShortPrice } from "@/server/catalog/money";
import { agendaHref, cancelHref } from "../../agenda-view";
import { completeAction, correctAction, noShowAction } from "../actions";
import { listOf, loadItem, type ItemProps } from "./load";

const { booking, appointment, agenda } = locales[rootLocale].dict;
const text = agenda.details;

// Never the name of the customer. R75: of another barber and unknown have the same title
export async function generateMetadata({ params }: ItemProps): Promise<Metadata> {
  const { item } = await loadItem((await params).id);
  return { title: item ? text.metaTitle : appointment.notFoundMetaTitle };
}

export default async function AgendaItemPage({ params, searchParams }: ItemProps) {
  const { viewer, item, now } = await loadItem((await params).id);
  if (!item) notFound();

  const { date, time } = wallClock(item.startsAt);
  const chosen = viewer.role === "admin" ? listOf((await searchParams).barbeiro) : undefined;
  // The list that the admin was seeing may not be the one of this appointment
  const barberId = viewer.role === "admin" ? (chosen ?? item.barberId) : undefined;
  const day = booking.longDate(weekdayOf(date), date);
  const { customer, customerPhone, awaitingResult, status } = item;
  const options = staffOptions(viewer.role, item, now);
  const cancelable = options === "result_now" || options === "result_later";
  const facts = [
    [text.when, `${day}, ${agenda.period(time, wallClock(item.endsAt).time)}`],
    [
      text.customer,
      <Masked
        key="name"
        shown={customer.masked}
        spoken={agenda.hiddenName(customer.firstWord, customer.lastInitial)}
      />,
    ],
    [
      text.phone,
      <Masked
        key="phone"
        shown={customerPhone.masked}
        spoken={agenda.hiddenPhone(customerPhone.lastDigits)}
      />,
    ],
    [text.price, formatShortPrice(item.priceCents)],
    ...(viewer.role === "admin" ? [[text.barber, item.barberName]] : []),
  ] as const;

  const choices: ResultChoice[] = [];
  if (options === "result_now") {
    choices.push(
      {
        label: text.complete,
        filled: true,
        result: "completed",
        done: text.completed,
        send: completeAction.bind(null, item.id),
      },
      {
        label: text.noShow,
        result: "no_show",
        done: text.noShowRecorded,
        send: noShowAction.bind(null, item.id),
      },
    );
  } else if (options === "correct") {
    const result = status === "completed" ? "no_show" : "completed";
    choices.push({
      label: text.correctTo[result],
      result,
      done: text.corrected,
      send: correctAction.bind(null, item.id, result),
    });
  }

  return (
    <>
      <StaffHeader role={viewer.role} demo={viewer.demo} current="agenda" />
      <main id="main" className={`container page ${styles.details}`}>
        <Link href={agendaHref(date, barberId)} prefetch={false} className="link-tap">
          {text.back}
        </Link>
        <h1 className="page-title">{item.serviceName}</h1>
        <AppointmentNews status={status} />
        <dl className={bookingStyles.facts}>
          {facts.map(([label, value]) => (
            <div key={label as string}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
          <div className={awaitingResult ? styles.awaiting : undefined}>
            <dt>{text.status}</dt>
            <dd>
              <AppointmentStatus
                status={awaitingResult ? "awaiting" : status}
                label={awaitingResult ? agenda.awaiting : appointment.statuses[status]}
              />
            </dd>
          </div>
          {/* R78: read from the database each time, and only text: no component of the browser
              receives it */}
          {item.cancelReason ? (
            <div>
              <dt>{text.reason}</dt>
              <dd className={styles.reason}>{item.cancelReason}</dd>
            </div>
          ) : null}
        </dl>
        {options === "result_later" ? (
          <p>{text.resultFrom(time, date === wallClock(now).date ? null : day)}</p>
        ) : null}
        {options === "ask_admin" ? <p>{text.askAdmin}</p> : null}
        {choices.length || cancelable ? (
          <ResultButtons
            key={status}
            choices={choices}
            labels={{
              changed: text.changed,
              tooEarly: text.tooEarly,
              pending: text.pending,
              unknown: text.unknown,
              noScript: text.noScript,
            }}
          >
            {cancelable ? (
              <Link
                href={cancelHref(item.id, chosen)}
                prefetch={false}
                className="button button-outline"
              >
                {text.cancel}
              </Link>
            ) : null}
          </ResultButtons>
        ) : null}
        <RefreshOnReturn />
      </main>
    </>
  );
}
