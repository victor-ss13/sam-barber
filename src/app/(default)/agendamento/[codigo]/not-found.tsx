import type { Metadata } from "next";
import styles from "@/components/Booking.module.scss";
import { BookingHeader } from "@/components/BookingHeader";
import { locales, rootLocale } from "@/i18n/locales";

const { dict } = locales[rootLocale];
const text = dict.appointment;

export const metadata: Metadata = { title: text.notFoundMetaTitle };

export default function AppointmentNotFound() {
  return (
    <>
      <BookingHeader backToSite={dict.booking.backToSite} />
      <main id="main" className={`container page ${styles.booking}`}>
        <h1>{text.notFoundTitle}</h1>
        <p>{text.notFoundText}</p>
      </main>
    </>
  );
}
