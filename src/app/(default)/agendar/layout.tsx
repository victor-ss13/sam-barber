import Link from "next/link";
import type { ReactNode } from "react";
import styles from "@/components/Booking.module.scss";
import { site } from "@/config/site";
import { locales, rootLocale } from "@/i18n/locales";

const { dict } = locales[rootLocale];

export default function BookingLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className={`container ${styles.header}`}>
        <span className={styles.brand}>{site.name}</span>
        <Link href="/" className="link-tap">
          {dict.booking.backToSite}
        </Link>
      </header>
      {children}
    </>
  );
}
