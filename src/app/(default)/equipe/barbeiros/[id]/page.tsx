import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { requireViewer } from "@/app/_auth/require-viewer";
import { ActiveToggle } from "@/components/ActiveToggle";
import { AppointmentLines } from "@/components/AppointmentLines";
import { BarberAccess } from "@/components/BarberAccess";
import { BarberForm } from "@/components/BarberForm";
import { FocusedNote } from "@/components/FocusedNote";
import { StaffHeader } from "@/components/StaffHeader";
import styles from "@/components/TimeOff.module.scss";
import { TimeOffList } from "@/components/TimeOffList";
import { locales, rootLocale } from "@/i18n/locales";
import { listOutsideHours } from "@/server/booking/outside-hours";
import { listTimeOff } from "@/server/booking/time-off";
import { getDb } from "@/server/db/client";
import { findBarber } from "@/server/staff/barbers";
import { shiftsFromHours } from "@/server/staff/shifts";
import {
  changeEmailAction,
  createAccessAction,
  newPasswordAction,
  setBarberActiveAction,
  updateBarberAction,
} from "../actions";
import { detailsHref } from "../../agenda-view";
import { appointmentLine, periodText } from "../../time-off-view";
import { removeTimeOffAction } from "./folgas/actions";

const { dict } = locales[rootLocale];
const text = dict.barbers;

type Param = string | string[] | undefined;
type Props = {
  params: Promise<{ id: string }>;
  // Set by the actions that bring the person here: how many were canceled, and that the hours
  // were saved. Only for the message
  searchParams?: Promise<{ folga?: Param; salvo?: Param }>;
};

// One check and one reading per request, shared by the title and the page.
// The role first: a visitor must not learn whether an id exists, not even from the title
const load = cache(async (id: string) => {
  const viewer = await requireViewer("/equipe/barbeiros/[id]", ["admin"]);
  const item = await findBarber(getDb(), id);
  return item ? { ...item, viewer } : null;
});

// The title of this page replaces the one of not-found.tsx, so it has to know both
export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const item = await load((await params).id);
  return { title: item ? text.editMetaTitle : text.notFoundMetaTitle };
}

export default async function EditBarberPage({ params, searchParams }: Props) {
  const item = await load((await params).id);
  if (!item) notFound();
  const { folga, salvo } = (await searchParams) ?? {};
  const now = new Date();
  const [timeOffs, outside] = await Promise.all([
    listTimeOff(getDb(), item.viewer, item.id, now),
    listOutsideHours(getDb(), item.viewer, item.id, now),
  ]);
  const canceled = typeof folga === "string" && /^\d{1,4}$/.test(folga) ? Number(folga) : null;
  const { empty, remove, removeText, removeConfirm, keep, removing } = dict.timeOff;
  const { removed, started, gone, unknown, noScript } = dict.timeOff;

  return (
    <>
      <StaffHeader role="admin" current="barbers" />
      <main id="main" className="container page">
        <Link href="/equipe/barbeiros" className="link-tap">
          {text.backToList}
        </Link>
        <h1 className="page-title">{text.editTitle}</h1>
        {canceled === null ? null : (
          <FocusedNote key={folga as string} className={styles.note}>
            {dict.timeOff.created(canceled)}
          </FocusedNote>
        )}
        {salvo && outside?.length ? (
          <FocusedNote key={String(salvo)} className={styles.note}>
            {dict.outsideHours.saved(outside.length)}
          </FocusedNote>
        ) : null}
        <BarberForm
          action={updateBarberAction.bind(null, item.id)}
          initialValues={{ name: item.name, shifts: shiftsFromHours(item.hours) }}
          labels={text.form}
        />
        {outside?.length ? (
          <section className={styles.section} aria-labelledby="outside">
            <h2 id="outside">{dict.outsideHours.title}</h2>
            <p>{dict.outsideHours.text}</p>
            <AppointmentLines items={outside.map(appointmentLine)} hrefOf={detailsHref} />
          </section>
        ) : null}
        <section className={styles.section} aria-labelledby="time-off">
          <h2 id="time-off">{dict.timeOff.title}</h2>
          <TimeOffList
            key={item.id}
            items={(timeOffs ?? []).map(({ id, startsAt, endsAt, removable }) => ({
              id,
              removable,
              text: periodText(startsAt, endsAt),
            }))}
            remove={removeTimeOffAction.bind(null, item.id)}
            labels={{
              ...{ empty, remove, removeText, removeConfirm, keep, removing },
              ...{ removed, started, gone, unknown, noScript },
            }}
          />
          {item.active ? (
            <p>
              <Link
                href={`/equipe/barbeiros/${item.id}/folgas/nova`}
                prefetch={false}
                className="button button-outline"
              >
                {dict.timeOff.add}
              </Link>
            </p>
          ) : null}
        </section>
        {/* key: moving to another barber starts with an empty memory */}
        <BarberAccess
          key={item.id}
          access={item.access}
          active={item.active}
          email={item.email ?? ""}
          create={createAccessAction.bind(null, item.id)}
          changeEmail={changeEmailAction.bind(null, item.id)}
          newPassword={newPasswordAction.bind(null, item.id)}
          labels={text.accessSection}
        />
        <ActiveToggle
          action={setBarberActiveAction.bind(null, item.id, !item.active)}
          note={item.active ? text.deactivateNote : text.inactiveNote}
          submit={item.active ? text.deactivate : text.reactivate}
          errors={text.activeErrors}
        />
      </main>
    </>
  );
}
