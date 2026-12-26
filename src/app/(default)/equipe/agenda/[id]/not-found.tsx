import type { Metadata } from "next";
import Link from "next/link";
import { requireViewer } from "@/app/_auth/require-viewer";
import { staffRoles } from "@/server/auth/roles";
import { StaffHeader } from "@/components/StaffHeader";
import { locales, rootLocale } from "@/i18n/locales";

const { appointment, agenda } = locales[rootLocale].dict;

export const metadata: Metadata = { title: appointment.notFoundMetaTitle };

// R75: one screen for malformed, unknown and of another barber
export default async function AgendaItemNotFound() {
  const { role, demo } = await requireViewer("/equipe/agenda/[id]", staffRoles, "visitor"); // the same check of the page
  return (
    <>
      <StaffHeader role={role} demo={demo} current="agenda" />
      <main id="main" className="container page">
        <h1 className="page-title">{appointment.notFoundTitle}</h1>
        <p>{agenda.details.notFoundText}</p>
        <Link href="/equipe" className="link-tap">
          {agenda.details.back}
        </Link>
      </main>
    </>
  );
}
