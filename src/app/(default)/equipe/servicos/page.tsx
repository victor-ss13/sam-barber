import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/app/_auth/require-role";
import { locales, rootLocale } from "@/i18n/locales";
import { listServices } from "@/server/catalog/services";
import { formatPrice } from "@/server/catalog/money";
import { getDb } from "@/server/db/client";
import styles from "./services.module.scss";

const { dict } = locales[rootLocale];
const text = dict.services;

export const metadata: Metadata = { title: text.metaTitle };

export default async function ServicesPage() {
  // Before reading anything: a page is its own door, not only the menu that links to it
  await requireRole(["admin"], "/equipe/servicos");
  const services = await listServices(getDb());

  return (
    <main id="main" className="container page">
      <Link href="/equipe" className="link-tap">
        {text.backToStaff}
      </Link>
      <h1 className="page-title">{text.title}</h1>
      <Link href="/equipe/servicos/novo" className="button">
        {text.newButton}
      </Link>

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
              <span className={item.active ? styles.active : styles.inactive}>
                {item.active ? (
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth="2" />
                    <path d="M6 10.5l3 3 5-6" stroke="currentColor" strokeWidth="2" />
                  </svg>
                ) : (
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth="2" />
                    <path d="M6 10h8" stroke="currentColor" strokeWidth="2" />
                  </svg>
                )}
                {item.active ? text.active : text.inactive}
              </span>
              <Link href={`/equipe/servicos/${item.id}`} className="link-tap">
                {text.edit}
                <span className="sr-only"> {item.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
