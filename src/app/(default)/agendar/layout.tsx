import type { ReactNode } from "react";
import { BookingHeader } from "@/components/BookingHeader";
import { BookingMemory } from "@/components/BookingMemory";
import { locales, rootLocale } from "@/i18n/locales";

const { dict } = locales[rootLocale];

export default function BookingLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <BookingHeader backToSite={dict.booking.backToSite} />
      <BookingMemory>{children}</BookingMemory>
    </>
  );
}
