import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/app/_auth/require-role";
import { ServiceForm } from "@/components/ServiceForm";
import { StaffHeader } from "@/components/StaffHeader";
import { locales, rootLocale } from "@/i18n/locales";
import { createServiceAction } from "../actions";

const { dict } = locales[rootLocale];
const text = dict.services;

export const metadata: Metadata = { title: text.newMetaTitle };

export default async function NewServicePage() {
  await requireRole(["admin"], "/equipe/servicos/novo");

  return (
    <>
      <StaffHeader role="admin" current="services" />
      <main id="main" className="container page">
        <Link href="/equipe/servicos" className="link-tap">
          {text.backToList}
        </Link>
        <h1 className="page-title">{text.newTitle}</h1>
        <ServiceForm
          action={createServiceAction}
          initialValues={{ name: "", duration: "", price: "" }}
          labels={text.form}
        />
      </main>
    </>
  );
}
