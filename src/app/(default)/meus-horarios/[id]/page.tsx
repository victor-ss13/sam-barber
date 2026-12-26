import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { accessEnded, readAccessToken } from "@/app/_auth/customer-access";
import { AppointmentDetails } from "@/components/AppointmentDetails";
import styles from "@/components/Booking.module.scss";
import { BookingHeader } from "@/components/BookingHeader";
import { RefreshOnReturn } from "@/components/RefreshOnReturn";
import { locales, rootLocale } from "@/i18n/locales";
import { findCustomerAppointment } from "@/server/customer/appointments";
import { getDb } from "@/server/db/client";
import { appointmentView } from "../../agendamento/view";
import { cancelMineAction } from "../actions";

const { dict } = locales[rootLocale];
const text = dict.appointment;

// One reading per request, shared by the title and the page. The access comes first: without it,
// the answer does not depend on the id
const load = cache(async (id: string) => {
  const token = await readAccessToken(); // before the database: see entrar/page.tsx
  const result = await findCustomerAppointment(getDb(), token, id, new Date());
  if (result.status === "no_access") accessEnded();
  return result.status === "found" ? result.appointment : null;
});

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const item = await load((await params).id);
  return { title: item ? text.metaTitle : text.notFoundMetaTitle };
}

export default async function MyAppointmentPage({ params }: Props) {
  const { id } = await params;
  const item = await load(id);
  if (!item) notFound();

  return (
    <>
      <BookingHeader backToSite={dict.booking.backToSite} />
      <main id="main" className={`container page ${styles.booking}`}>
        <Link href="/meus-horarios" prefetch={false} className="link-tap">
          {dict.customer.details.back}
        </Link>
        <h1>{text.title}</h1>
        <AppointmentDetails
          key={id}
          initial={appointmentView(item, new Date())}
          cancel={cancelMineAction.bind(null, id)}
          labels={text.details}
        />
        <RefreshOnReturn />
      </main>
    </>
  );
}
