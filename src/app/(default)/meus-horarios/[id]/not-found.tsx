import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/components/Booking.module.scss";
import { BookingHeader } from "@/components/BookingHeader";
import { locales, rootLocale } from "@/i18n/locales";

const { dict } = locales[rootLocale];

export const metadata: Metadata = { title: dict.appointment.notFoundMetaTitle };

// R96: the same for the one of another phone and for one that does not exist
export default function MyAppointmentNotFound() {
  return (
    <>
      <BookingHeader backToSite={dict.booking.backToSite} />
      <main id="main" className={`container page ${styles.booking}`}>
        <h1>{dict.appointment.notFoundTitle}</h1>
        <p>{dict.customer.details.notFoundText}</p>
        <Link href="/meus-horarios" prefetch={false} className="link-tap">
          {dict.customer.details.back}
        </Link>
      </main>
    </>
  );
}
