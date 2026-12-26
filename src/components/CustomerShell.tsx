// The frame of the pages of the customer
import type { ReactNode } from "react";
import { BookingHeader } from "@/components/BookingHeader";
import { locales, rootLocale } from "@/i18n/locales";
import styles from "./Booking.module.scss";

export function CustomerShell({ children }: { children: ReactNode }) {
  return (
    <>
      <BookingHeader backToSite={locales[rootLocale].dict.booking.backToSite} />
      <main id="main" className={`container page ${styles.booking}`}>
        {children}
      </main>
    </>
  );
}
