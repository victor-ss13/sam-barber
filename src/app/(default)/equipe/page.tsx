import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireViewer } from "@/app/_auth/require-viewer";
import { staffRoles } from "@/server/auth/roles";
import { Agenda } from "@/components/Agenda";
import styles from "@/components/Agenda.module.scss";
import { RefreshOnReturn } from "@/components/RefreshOnReturn";
import { ScrollToNow } from "@/components/ScrollToNow";
import { StaffHeader } from "@/components/StaffHeader";
import { locales, rootLocale } from "@/i18n/locales";
import { firstWorkingDay, readAgenda } from "@/server/booking/agenda";
import {
  agendaDay,
  isBookableDate,
  neighborDays,
  wallClock,
  weekdayOf,
} from "@/server/booking/calendar";
import { getDb } from "@/server/db/client";
import { agendaHref, chosenBarber, newBookingHref } from "./agenda-view";

const { booking, agenda: text } = locales[rootLocale].dict;

type Param = string | string[] | undefined;
// entrada: set by the entry of the demo
type Props = { searchParams: Promise<{ dia?: Param; barbeiro?: Param; entrada?: Param }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { role } = await requireViewer("/equipe", staffRoles, "visitor");
  const { date } = agendaDay((await searchParams).dia, new Date());
  return { title: text.metaTitle(text.titles[role], booking.longDate(weekdayOf(date), date)) };
}

export default async function AgendaPage({ searchParams }: Props) {
  const viewer = await requireViewer("/equipe", staffRoles, "visitor");
  const params = await searchParams;
  const now = new Date();
  // A visitor who just got in: today may have nobody working, as on Sunday and Monday
  if (params.entrada && viewer.demo) {
    const today = wallClock(now).date;
    const first = await firstWorkingDay(getDb(), viewer, today);
    redirect(agendaHref(first === today ? null : first, undefined));
  }
  const { date, invalid } = agendaDay(params.dia, now);
  const barbers = await readAgenda(getDb(), viewer, { date, now });

  // For a barber "?barbeiro=" is not even looked at: the read above already has only their own
  const chosen = viewer.role === "admin" ? chosenBarber(barbers, params.barbeiro)?.id : undefined;
  const { previous, next } = neighborDays(date);
  const day = text.fullDate(weekdayOf(date), date);
  // What the booking opens with: the day, if it can be booked (R59), and the barber that the
  // admin chose on the phone
  const newBooking = newBookingHref({
    ...(isBookableDate(date, now) ? { dia: date } : {}),
    ...(chosen && params.barbeiro === chosen ? { barbeiro: chosen } : {}),
  });

  // The links do not prefetch: each one would read a whole agenda that may never be opened
  return (
    <>
      <StaffHeader role={viewer.role} demo={viewer.demo} current="agenda" />
      <main id="main" className={`container ${styles.page}`}>
        <h1 className="page-title">{text.titles[viewer.role]}</h1>
        {invalid ? <p className={styles.notice}>{text.invalidDay}</p> : null}
        <div className={styles.day}>
          <h2>{day}</h2>
          <nav aria-label={text.daysLabel}>
            {previous ? (
              <Link
                href={agendaHref(previous, chosen)}
                prefetch={false}
                scroll={false}
                className="button button-outline"
              >
                {text.previousDay}
              </Link>
            ) : null}
            {next ? (
              <Link
                href={agendaHref(next, chosen)}
                prefetch={false}
                scroll={false}
                className="button button-outline"
              >
                {text.nextDay}
              </Link>
            ) : null}
            {date === wallClock(now).date ? null : (
              <Link
                href={agendaHref(null, chosen)}
                prefetch={false}
                scroll={false}
                className="link-tap"
              >
                {text.today}
              </Link>
            )}
          </nav>
        </div>
        <p>
          <Link href={newBooking} prefetch={false} className="button">
            {text.newBooking}
          </Link>
        </p>
        <Agenda role={viewer.role} barbers={barbers} chosen={chosen} date={date} now={now} />
        <ScrollToNow />
        <RefreshOnReturn />
      </main>
    </>
  );
}
