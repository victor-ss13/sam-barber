import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { AppointmentStatus } from "@/components/AppointmentStatus";
import styles from "@/components/Booking.module.scss";
import { BookingHeader } from "@/components/BookingHeader";
import { locales, rootLocale } from "@/i18n/locales";
import { findAppointment } from "@/server/booking/appointment";
import { weekdayOf } from "@/server/booking/calendar";
import { formatShortPrice } from "@/server/catalog/money";
import { getDb } from "@/server/db/client";

const { dict } = locales[rootLocale];
const text = dict.appointment;

// One reading per request, shared by the title and the page
const load = cache((code: string) => findAppointment(getDb(), code));

// Never the code: a title goes to the history and to the tabs.
// The title of this page replaces the one of not-found.tsx, so it has to know both
export async function generateMetadata({
  params,
}: PageProps<"/agendamento/[codigo]">): Promise<Metadata> {
  const item = await load((await params).codigo);
  return { title: item ? text.metaTitle : text.notFoundMetaTitle };
}

export default async function AppointmentPage({ params }: PageProps<"/agendamento/[codigo]">) {
  const item = await load((await params).codigo);
  if (!item) notFound();

  const facts = [
    [text.service, item.serviceName],
    [text.barber, item.barberName],
    [text.date, dict.booking.longDate(weekdayOf(item.date), item.date)],
    [text.time, item.time],
    [text.price, formatShortPrice(item.priceCents)],
  ];
  return (
    <>
      <BookingHeader backToSite={dict.booking.backToSite} />
      <main id="main" className={`container page ${styles.booking}`}>
        <h1>{text.title}</h1>
        <dl className={styles.facts}>
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
          <div>
            <dt>{text.status}</dt>
            <dd>
              <AppointmentStatus status={item.status} label={text.statuses[item.status]} />
            </dd>
          </div>
        </dl>
      </main>
    </>
  );
}
