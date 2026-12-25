import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { AppointmentDetails } from "@/components/AppointmentDetails";
import styles from "@/components/Booking.module.scss";
import { BookingHeader } from "@/components/BookingHeader";
import { locales, rootLocale } from "@/i18n/locales";
import { findAppointment } from "@/server/booking/appointment";
import { getDb } from "@/server/db/client";
import { cancelAction } from "../actions";
import { appointmentView } from "../view";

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
  const { codigo } = await params;
  const item = await load(codigo);
  if (!item) notFound();

  return (
    <>
      <BookingHeader backToSite={dict.booking.backToSite} />
      <main id="main" className={`container page ${styles.booking}`}>
        <h1>{text.title}</h1>
        {/* Reading never cancels (R68): only the action does, and it is always a POST */}
        <AppointmentDetails
          initial={appointmentView(item, new Date())}
          cancel={cancelAction.bind(null, codigo)}
          labels={text.details}
        />
      </main>
    </>
  );
}
