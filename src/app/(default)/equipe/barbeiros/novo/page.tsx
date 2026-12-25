import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/app/_auth/require-role";
import { BarberForm } from "@/components/BarberForm";
import { StaffHeader } from "@/components/StaffHeader";
import { locales, rootLocale } from "@/i18n/locales";
import { createBarberAction } from "../actions";
import { blankShift } from "../form-state";

const { dict } = locales[rootLocale];
const text = dict.barbers;

export const metadata: Metadata = { title: text.newMetaTitle };

export default async function NewBarberPage() {
  await requireRole(["admin"], "/equipe/barbeiros/novo");

  return (
    <>
      <StaffHeader role="admin" current="barbers" />
      <main id="main" className="container page">
        <Link href="/equipe/barbeiros" className="link-tap">
          {text.backToList}
        </Link>
        <h1 className="page-title">{text.newTitle}</h1>
        <BarberForm
          action={createBarberAction}
          initialValues={{ name: "", shifts: [blankShift] }}
          labels={text.form}
        />
      </main>
    </>
  );
}
