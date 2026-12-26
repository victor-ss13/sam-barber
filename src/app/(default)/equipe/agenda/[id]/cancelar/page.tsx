import type { Metadata } from "next";
import { notFound, redirect, RedirectType } from "next/navigation";
import styles from "@/components/Agenda.module.scss";
import { CancelForm } from "@/components/CancelForm";
import { StaffHeader } from "@/components/StaffHeader";
import { locales, rootLocale } from "@/i18n/locales";
import { wallClock, weekdayOf } from "@/server/booking/calendar";
import { detailsHref } from "../../../agenda-view";
import { cancelAction } from "../../actions";
import { listOf, loadItem, type ItemProps } from "../load";

const { booking, appointment, agenda } = locales[rootLocale].dict;
// A function does not cross to the browser
const { text: summary, ...text } = agenda.cancel;

export async function generateMetadata({ params }: ItemProps): Promise<Metadata> {
  const { item } = await loadItem((await params).id);
  return { title: item ? text.metaTitle : appointment.notFoundMetaTitle };
}

export default async function CancelPage({ params, searchParams }: ItemProps) {
  const { viewer, item } = await loadItem((await params).id);
  if (!item) notFound();
  const details = detailsHref(
    item.id,
    viewer.role === "admin" ? listOf((await searchParams).barbeiro) : undefined,
  );
  // Also the way out after canceling: the action refreshes this page, which finds the new state.
  // "replace", so that "back" does not come here again
  if (item.status !== "scheduled") redirect(details, RedirectType.replace);

  const { date, time } = wallClock(item.startsAt);
  return (
    <>
      <StaffHeader role={viewer.role} demo={viewer.demo} current="agenda" />
      <main id="main" className={`container page ${styles.details}`}>
        <h1 className="page-title">{text.title}</h1>
        <p>{summary(item.serviceName, booking.longDate(weekdayOf(date), date), time)}</p>
        <CancelForm
          cancel={cancelAction.bind(null, item.id)}
          back={details}
          labels={text}
          changed={agenda.details.changed}
          simulated={booking.simulated}
        />
      </main>
    </>
  );
}
