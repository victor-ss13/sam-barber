// The notices of the customers, for the admin (R30, R32, R76, R84)
import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { requireViewer } from "@/app/_auth/require-viewer";
import { Masked } from "@/components/Masked";
import { NoticeStatus } from "@/components/NoticeStatus";
import { StaffHeader } from "@/components/StaffHeader";
import headerStyles from "@/components/StaffHeader.module.scss";
import { locales, rootLocale } from "@/i18n/locales";
import { wallClock, weekdayOf } from "@/server/booking/calendar";
import { isCursor } from "@/server/booking/cursor";
import { listNotices, type Notice } from "@/server/booking/notices";
import { getDb } from "@/server/db/client";
import styles from "@/styles/register.module.scss";
import { detailsHref } from "../agenda-view";

const { booking, agenda, notices: text } = locales[rootLocale].dict;
const path = "/equipe/avisos";
const adminOnly = ["admin"] as const;

type Param = string | string[] | undefined;
type Props = { searchParams: Promise<{ filtro?: Param; antes?: Param }> };

export const metadata: Metadata = { title: text.metaTitle };

// The tab and where the page starts. Only a cursor, which has no data of anyone
const url = (failedOnly: boolean, antes?: string) => {
  const query = new URLSearchParams();
  if (failedOnly) query.set("filtro", "falha");
  if (antes) query.set("antes", antes);
  return query.size ? `${path}?${query}` : path;
};

export default async function NoticesPage({ searchParams }: Props) {
  const viewer = await requireViewer(path, adminOnly, "visitor");
  const { filtro, antes } = await searchParams;
  const failedOnly = filtro === "falha";
  const result = await listNotices(getDb(), viewer, { failedOnly, after: antes });
  // The role was checked above, and once more there
  if (result.status !== "found") forbidden();
  const first = !isCursor(antes);
  const empty = !first ? text.noOlder : failedOnly ? text.emptyFailed : text.empty;

  // The links do not prefetch: each one would read a list that may never be opened
  return (
    <>
      <StaffHeader role="admin" demo={viewer.demo} current="notices" />
      <main id="main" className="container page">
        <h1 className="page-title">{text.title}</h1>
        <p>{text.simulatedNote}</p>
        <nav aria-label={text.tabsLabel} className={headerStyles.tabs}>
          {/* Another tab starts from the newest */}
          <Link href={url(false)} prefetch={false} aria-current={failedOnly ? undefined : "true"}>
            {text.all}
          </Link>
          <Link href={url(true)} prefetch={false} aria-current={failedOnly ? "true" : undefined}>
            {text.failed}
          </Link>
        </nav>
        {result.notices.length ? (
          <ol className={styles.list}>
            {result.notices.map((notice) => (
              <li key={`${notice.appointmentId}-${notice.kind}-${notice.channel}`}>
                <Item notice={notice} />
              </li>
            ))}
          </ol>
        ) : (
          <p className={styles.empty}>{empty}</p>
        )}
        {result.older ? (
          <p>
            <Link href={url(failedOnly, result.older)} prefetch={false} className="link-tap">
              {text.older}
            </Link>
          </p>
        ) : null}
        {first ? null : (
          <p>
            <Link href={url(failedOnly)} prefetch={false} className="link-tap">
              {text.newest}
            </Link>
          </p>
        )}
      </main>
    </>
  );
}

const dayAndTime = (instant: Date) => {
  const { date, time } = wallClock(instant);
  return { day: booking.longDate(weekdayOf(date), date), time };
};

function Item({ notice }: { notice: Notice }) {
  const sent = dayAndTime(notice.createdAt);
  const booked = dayAndTime(notice.startsAt);
  const { customer } = notice;
  return (
    <Link href={detailsHref(notice.appointmentId)} prefetch={false} className={styles.linkRow}>
      <span className={styles.info}>
        <span>
          <strong>{text.kinds[notice.kind]}</strong>, {text.channels[notice.channel]}
        </span>{" "}
        <span>
          <Masked
            shown={customer.masked}
            spoken={agenda.hiddenName(customer.firstWord, customer.lastInitial)}
          />
        </span>{" "}
        <span>
          {text.appointment(notice.serviceName, notice.barberName, booked.day, booked.time)}
        </span>{" "}
        <span className={styles.details}>
          {sent.day}, {sent.time}
        </span>
      </span>{" "}
      <NoticeStatus status={notice.status} label={text.statuses[notice.status]} />
    </Link>
  );
}
