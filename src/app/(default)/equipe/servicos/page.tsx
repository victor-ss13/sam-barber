import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/app/_auth/require-role";
import { ActiveStatus } from "@/components/ActiveStatus";
import { StaffHeader } from "@/components/StaffHeader";
import { locales, rootLocale } from "@/i18n/locales";
import { listServices } from "@/server/catalog/services";
import { formatPrice } from "@/server/catalog/money";
import { getDb } from "@/server/db/client";
import styles from "@/styles/register.module.scss";

const { dict } = locales[rootLocale];
const text = dict.services;

export const metadata: Metadata = { title: text.metaTitle };

export default async function ServicesPage() {
  // Before reading anything: a page is its own door, not only the menu that links to it
  const { demo } = await requireRole(["admin"], "/equipe/servicos", { visitor: true });
  const services = await listServices(getDb());

  return (
    <>
      <StaffHeader role="admin" current="services" />
      <main id="main" className="container page">
        <h1 className="page-title">{text.title}</h1>
        {demo ? (
          <p>{dict.staff.readOnly}</p>
        ) : (
          <Link href="/equipe/servicos/novo" className="button">
            {text.newButton}
          </Link>
        )}

        {services.length === 0 ? (
          <div className={styles.empty}>
            <p>{text.empty}</p>
            <p>{text.emptyHint}</p>
          </div>
        ) : (
          <ul className={styles.list}>
            {services.map((item) => (
              <li key={item.id} className={styles.row}>
                <div className={styles.info}>
                  <span className={styles.name}>{item.name}</span>
                  <span className={styles.details}>
                    {item.durationMinutes} {text.minutes} · {formatPrice(item.priceCents)}
                  </span>
                </div>
                <ActiveStatus active={item.active} labels={text} />
                <Link href={`/equipe/servicos/${item.id}`} className="link-tap">
                  {demo ? dict.staff.view : text.edit}
                  <span className="sr-only"> {item.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
