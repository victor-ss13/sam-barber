import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { requireViewer } from "@/app/_auth/require-viewer";
import styles from "@/components/Agenda.module.scss";
import { AppointmentStatus } from "@/components/AppointmentStatus";
import bookingStyles from "@/components/Booking.module.scss";
import { Masked } from "@/components/Masked";
import { RefreshOnReturn } from "@/components/RefreshOnReturn";
import { StaffHeader } from "@/components/StaffHeader";
import { locales, rootLocale } from "@/i18n/locales";
import { findAgendaItem } from "@/server/booking/agenda";
import { wallClock, weekdayOf } from "@/server/booking/calendar";
import { formatShortPrice } from "@/server/catalog/money";
import { getDb } from "@/server/db/client";
import { isId } from "@/server/input";
import { agendaHref } from "../../agenda-view";

const { booking, appointment, agenda } = locales[rootLocale].dict;
const text = agenda.details;

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ barbeiro?: string | string[] }>;
};

// One check and one reading per request, shared by the title and the page
const load = cache(async (id: string) => {
  const viewer = await requireViewer("/equipe/agenda/[id]");
  return { viewer, item: await findAgendaItem(getDb(), viewer, id, new Date()) };
});

// Never the name of the customer. R75: of another barber and unknown have the same title
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { item } = await load((await params).id);
  return { title: item ? text.metaTitle : appointment.notFoundMetaTitle };
}

export default async function AgendaItemPage({ params, searchParams }: Props) {
  const { viewer, item } = await load((await params).id);
  if (!item) notFound();

  const { date, time } = wallClock(item.startsAt);
  const { barbeiro } = await searchParams;
  // The barber whose list the admin was seeing, which may not be the one of this appointment
  const barberId =
    viewer.role === "admin"
      ? typeof barbeiro === "string" && isId(barbeiro)
        ? barbeiro
        : item.barberId
      : undefined;
  const { customer, customerPhone, awaitingResult, status } = item;
  const facts = [
    [
      text.when,
      `${booking.longDate(weekdayOf(date), date)}, ${agenda.period(time, wallClock(item.endsAt).time)}`,
    ],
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

  return (
    <>
      <StaffHeader role={viewer.role} current="agenda" />
      <main id="main" className={`container page ${styles.details}`}>
        <Link href={agendaHref(date, barberId)} prefetch={false} className="link-tap">
          {text.back}
        </Link>
        <h1 className="page-title">{item.serviceName}</h1>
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
        </dl>
        <RefreshOnReturn />
      </main>
    </>
  );
}
