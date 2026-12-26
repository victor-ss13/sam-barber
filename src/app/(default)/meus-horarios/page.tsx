import type { Metadata } from "next";
import Link from "next/link";
import { accessEnded, readAccessToken } from "@/app/_auth/customer-access";
import styles from "@/components/Booking.module.scss";
import { BookingHeader } from "@/components/BookingHeader";
import { RefreshOnReturn } from "@/components/RefreshOnReturn";
import { locales, rootLocale } from "@/i18n/locales";
import { weekdayOf } from "@/server/booking/calendar";
import { formatShortPrice } from "@/server/catalog/money";
import { listCustomerAppointments } from "@/server/customer/appointments";
import { getDb } from "@/server/db/client";
import register from "@/styles/register.module.scss";
import { signOutCustomerAction } from "./actions";

const { dict } = locales[rootLocale];
const text = dict.customer.list;

export const metadata: Metadata = { title: text.metaTitle };

export default async function MyAppointmentsPage() {
  const token = await readAccessToken(); // before the database: see entrar/page.tsx
  const result = await listCustomerAppointments(getDb(), token, new Date());
  if (result.status === "no_access") accessEnded();

  return (
    <>
      <BookingHeader backToSite={dict.booking.backToSite} />
      <main id="main" className={`container page ${styles.booking}`}>
        <h1>{text.title}</h1>
        {result.appointments.length ? (
          <ul className={register.list}>
            {result.appointments.map((item) => (
              <li key={item.id} className={register.row}>
                <span className={register.info}>
                  <span className={register.name}>
                    {text.item(item.serviceName, item.barberName)}
                  </span>{" "}
                  <span>
                    {text.when(dict.booking.longDate(weekdayOf(item.date), item.date), item.time)}
                  </span>{" "}
                  <span>{formatShortPrice(item.priceCents)}</span>
                </span>
                <Link href={`/meus-horarios/${item.id}`} prefetch={false} className="link-tap">
                  {text.see}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p>{text.empty}</p>
        )}
        <p>
          <Link href="/agendar" className="button">
            {text.book}
          </Link>
        </p>
        <form action={signOutCustomerAction}>
          <button type="submit" className="link-tap">
            {text.signOut}
          </button>
        </form>
        <RefreshOnReturn />
      </main>
    </>
  );
}
