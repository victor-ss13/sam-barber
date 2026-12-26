import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireRole } from "@/app/_auth/require-role";
import { StaffHeader } from "@/components/StaffHeader";
import { TimeOffForm } from "@/components/TimeOffForm";
import { locales, rootLocale } from "@/i18n/locales";
import { earliestTimeOff, latestTimeOff } from "@/server/booking/time-off-period";
import { getDb } from "@/server/db/client";
import { findBarber } from "@/server/staff/barbers";
import { fullDay } from "../../../../time-off-view";
import { createTimeOffAction, previewTimeOffAction } from "../actions";

const { dict } = locales[rootLocale];
const text = dict.timeOff.form;
const route = "/equipe/barbeiros/[id]/folgas/nova";

export async function generateMetadata(): Promise<Metadata> {
  await requireRole(["admin"], route, { visitor: true });
  return { title: text.metaTitle };
}

export default async function NewTimeOffPage({ params }: { params: Promise<{ id: string }> }) {
  const { demo } = await requireRole(["admin"], route, { visitor: true });
  const item = await findBarber(getDb(), (await params).id);
  if (!item) notFound();
  const barberHref = `/equipe/barbeiros/${item.id}`;
  if (!item.active) redirect(barberHref); // R85

  const now = new Date();
  const { kind, days, part, firstDay, lastDay, day, start, end } = text;
  const { next, checking, checkTitle, edit, saving, changed, overlaps, unavailable } = text;
  const { unknown, noScript } = dict.timeOff;

  return (
    <>
      <StaffHeader role="admin" demo={demo} current="barbers" />
      <main id="main" className="container page">
        <Link href={barberHref} className="link-tap">
          {text.back}
        </Link>
        <h1 className="page-title">{text.title}</h1>
        <p>{item.name}</p>
        <TimeOffForm
          preview={previewTimeOffAction.bind(null, item.id)}
          create={createTimeOffAction.bind(null, item.id)}
          hint={text.hint(fullDay(earliestTimeOff(now)))}
          limits={{ min: earliestTimeOff(now), max: latestTimeOff(now) }}
          labels={{
            ...{ kind, days, part, firstDay, lastDay, day, start, end },
            ...{ next, checking, checkTitle, edit, saving, changed, overlaps, unavailable },
            ...{ unknown, noScript },
          }}
        />
      </main>
    </>
  );
}
