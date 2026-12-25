import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { requireRole } from "@/app/_auth/require-role";
import { ServiceForm } from "@/components/ServiceForm";
import { StaffHeader } from "@/components/StaffHeader";
import { locales, rootLocale } from "@/i18n/locales";
import { formatPriceInput } from "@/server/catalog/money";
import { findService } from "@/server/catalog/services";
import { getDb } from "@/server/db/client";
import styles from "@/styles/register.module.scss";
import { setServiceActiveAction, updateServiceAction } from "../actions";

const { dict } = locales[rootLocale];
const text = dict.services;

type Props = { params: Promise<{ id: string }> };

// One check and one reading per request, shared by the title and the page.
// The role first: a visitor must not learn whether an id exists, not even from the title
const load = cache(async (id: string) => {
  await requireRole(["admin"], "/equipe/servicos/[id]");
  return findService(getDb(), id);
});

// The title of this page replaces the one of not-found.tsx, so it has to know both
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const item = await load((await params).id);
  return { title: item ? text.editMetaTitle : text.notFoundMetaTitle };
}

// In this version of Next, params is a Promise
export default async function EditServicePage({ params }: Props) {
  const item = await load((await params).id);
  if (!item) notFound();

  return (
    <>
      <StaffHeader role="admin" current="services" />
      <main id="main" className="container page">
        <Link href="/equipe/servicos" className="link-tap">
          {text.backToList}
        </Link>
        <h1 className="page-title">{text.editTitle}</h1>
        <ServiceForm
          action={updateServiceAction.bind(null, item.id)}
          initialValues={{
            name: item.name,
            duration: String(item.durationMinutes),
            price: formatPriceInput(item.priceCents),
          }}
          labels={text.form}
        />
        {/* Its own form: it works even before the JavaScript loads */}
        <form
          className={styles.toggle}
          action={setServiceActiveAction.bind(null, item.id, !item.active)}
        >
          {item.active ? null : <p>{text.inactiveNote}</p>}
          <button type="submit" className="button button-outline">
            {item.active ? text.deactivate : text.reactivate}
          </button>
        </form>
      </main>
    </>
  );
}
