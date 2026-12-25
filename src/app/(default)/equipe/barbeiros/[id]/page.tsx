import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/app/_auth/require-role";
import { ActiveToggle } from "@/components/ActiveToggle";
import { BarberAccess } from "@/components/BarberAccess";
import { BarberForm } from "@/components/BarberForm";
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

export const metadata: Metadata = { title: text.editMetaTitle };

export default async function EditBarberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // The role first: a visitor must not learn whether an id exists
  await requireRole(["admin"], "/equipe/barbeiros/[id]");
  const item = await findBarber(getDb(), id);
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
  );
}
