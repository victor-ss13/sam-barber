import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/app/_auth/require-role";
import { ActiveStatus } from "@/components/ActiveStatus";
import { StaffHeader } from "@/components/StaffHeader";
import { locales, rootLocale } from "@/i18n/locales";
import { getDb } from "@/server/db/client";
import { listBarbers } from "@/server/staff/barbers";
import styles from "@/styles/register.module.scss";

const { dict } = locales[rootLocale];
const text = dict.barbers;

export const metadata: Metadata = { title: text.metaTitle };

export default async function BarbersPage() {
  const { demo } = await requireRole(["admin"], "/equipe/barbeiros", { visitor: true });
  const barbers = await listBarbers(getDb());

  return (
    <>
      <StaffHeader role="admin" demo={demo} current="barbers" />
      <main id="main" className="container page">
        <h1 className="page-title">{text.title}</h1>
        {demo ? (
          <p>{dict.staff.readOnly}</p>
        ) : (
          <Link href="/equipe/barbeiros/novo" className="button">
            {text.newButton}
          </Link>
        )}

        {barbers.length === 0 ? (
          <div className={styles.empty}>
            <p>{text.empty}</p>
            <p>{text.emptyHint}</p>
          </div>
        ) : (
          <ul className={styles.list}>
            {barbers.map((item) => (
              <li key={item.id} className={styles.row}>
                <div className={styles.info}>
                  <span className={styles.name}>{item.name}</span>
                  <span className={styles.details}>
                    {item.days.length
                      ? [1, 2, 3, 4, 5, 6, 0]
                          .filter((day) => (item.days as number[]).includes(day))
                          .map((day) => text.weekdaysShort[day])
                          .join(", ")
                      : text.noDays}
                  </span>
                  <span className={styles.details}>{text.access[item.access]}</span>
                </div>
                <ActiveStatus active={item.active} labels={text} />
                <Link href={`/equipe/barbeiros/${item.id}`} className="link-tap">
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
