import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/app/_auth/require-role";
import { ServiceForm } from "@/components/ServiceForm";
import { locales, rootLocale } from "@/i18n/locales";
import { formatPriceInput } from "@/server/catalog/money";
import { findService } from "@/server/catalog/services";
import { getDb } from "@/server/db/client";
import styles from "@/styles/register.module.scss";
import { setServiceActiveAction, updateServiceAction } from "../actions";

const { dict } = locales[rootLocale];
const text = dict.services;

export const metadata: Metadata = { title: text.editMetaTitle };

// In this version of Next, params is a Promise
export default async function EditServicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // The role first: a visitor must not learn whether an id exists
  await requireRole(["admin"], "/equipe/servicos/[id]");
  const item = await findService(getDb(), id);
  if (!item) notFound();

  return (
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
  );
}
