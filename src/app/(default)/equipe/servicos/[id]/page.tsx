import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { requireRole } from "@/app/_auth/require-role";
import { ActiveStatus } from "@/components/ActiveStatus";
import { ServiceForm } from "@/components/ServiceForm";
import { StaffHeader } from "@/components/StaffHeader";
import { locales, rootLocale } from "@/i18n/locales";
import { formatPrice, formatPriceInput } from "@/server/catalog/money";
import { findService, type Service } from "@/server/catalog/services";
import { getDb } from "@/server/db/client";
import styles from "@/styles/register.module.scss";
import { setServiceActiveAction, updateServiceAction } from "../actions";

const { dict } = locales[rootLocale];
const text = dict.services;

type Props = { params: Promise<{ id: string }> };

// One check and one reading per request, shared by the title and the page.
// The role first: a visitor must not learn whether an id exists, not even from the title
const load = cache(async (id: string) => {
  const { demo } = await requireRole(["admin"], "/equipe/servicos/[id]", { visitor: true });
  const item = await findService(getDb(), id);
  return item ? { ...item, demo } : null;
});

// The title of this page replaces the one of not-found.tsx, so it has to know both
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const item = await load((await params).id);
  if (!item) return { title: text.notFoundMetaTitle };
  return { title: item.demo ? text.viewMetaTitle : text.editMetaTitle };
}

// In this version of Next, params is a Promise
export default async function EditServicePage({ params }: Props) {
  const item = await load((await params).id);
  if (!item) notFound();
  if (item.demo) return <ServiceView item={item} />;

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

// R107: the visitor of the demo sees the record as text, with nothing to send
function ServiceView({ item }: { item: Service }) {
  return (
    <>
      <StaffHeader role="admin" demo current="services" />
      <main id="main" className="container page">
        <Link href="/equipe/servicos" className="link-tap">
          {text.backToList}
        </Link>
        <h1 className="page-title">{text.viewTitle}</h1>
        <p>{dict.staff.readOnly}</p>
        <dl className={styles.facts}>
          <dt>{text.form.name}</dt>
          <dd>{item.name}</dd>
          <dt>{text.form.duration}</dt>
          <dd>
            {item.durationMinutes} {text.minutes}
          </dd>
          <dt>{text.form.price}</dt>
          <dd>{formatPrice(item.priceCents)}</dd>
        </dl>
        <ActiveStatus active={item.active} labels={text} />
      </main>
    </>
  );
}
