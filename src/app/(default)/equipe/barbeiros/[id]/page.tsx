import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { requireRole } from "@/app/_auth/require-role";
import { ActiveToggle } from "@/components/ActiveToggle";
import { BarberAccess } from "@/components/BarberAccess";
import { BarberForm } from "@/components/BarberForm";
import { StaffHeader } from "@/components/StaffHeader";
import { locales, rootLocale } from "@/i18n/locales";
import { getDb } from "@/server/db/client";
import { findBarber } from "@/server/staff/barbers";
import {
  changeEmailAction,
  createAccessAction,
  newPasswordAction,
  setBarberActiveAction,
  updateBarberAction,
} from "../actions";
import { fieldName } from "../form-state";

const { dict } = locales[rootLocale];
const text = dict.barbers;

type Props = { params: Promise<{ id: string }> };

// One check and one reading per request, shared by the title and the page.
// The role first: a visitor must not learn whether an id exists, not even from the title
const load = cache(async (id: string) => {
  await requireRole(["admin"], "/equipe/barbeiros/[id]");
  return findBarber(getDb(), id);
});

// The title of this page replaces the one of not-found.tsx, so it has to know both
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const item = await load((await params).id);
  return { title: item ? text.editMetaTitle : text.notFoundMetaTitle };
}

export default async function EditBarberPage({ params }: Props) {
  const item = await load((await params).id);
  if (!item) notFound();

  const hours = Object.fromEntries(
    item.hours.flatMap(({ weekday, periods }) =>
      periods.flatMap(({ start, end }, period) => [
        [fieldName(weekday, period, "start"), start],
        [fieldName(weekday, period, "end"), end],
      ]),
    ),
  );

  return (
    <>
      <StaffHeader role="admin" current="barbers" />
      <main id="main" className="container page">
        <Link href="/equipe/barbeiros" className="link-tap">
          {text.backToList}
        </Link>
        <h1 className="page-title">{text.editTitle}</h1>
        <BarberForm
          action={updateBarberAction.bind(null, item.id)}
          initialValues={{ name: item.name, hours }}
          labels={text.form}
        />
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
