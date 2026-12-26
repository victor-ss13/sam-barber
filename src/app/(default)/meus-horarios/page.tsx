import type { Metadata } from "next";
import Link from "next/link";
import { accessEnded, readAccessToken } from "@/app/_auth/customer-access";
import { AppointmentStatus } from "@/components/AppointmentStatus";
import styles from "@/components/Booking.module.scss";
import { CustomerShell } from "@/components/CustomerShell";
import { FocusedNote } from "@/components/FocusedNote";
import { RefreshOnReturn } from "@/components/RefreshOnReturn";
import tabStyles from "@/components/StaffHeader.module.scss";
import { locales, rootLocale } from "@/i18n/locales";
import { weekdayOf } from "@/server/booking/calendar";
import { isCursor } from "@/server/booking/cursor";
import { formatShortPrice } from "@/server/catalog/money";
import { findProfile } from "@/server/customer/account";
import {
  listCustomerAppointments,
  listHistory,
  type CustomerItem,
  type HistoryItem,
  type HistoryTab,
} from "@/server/customer/appointments";
import { getDb } from "@/server/db/client";
import register from "@/styles/register.module.scss";
import { signOutCustomerAction } from "./actions";

const { dict } = locales[rootLocale];
const text = dict.customer.list;
const path = "/meus-horarios";

export const metadata: Metadata = { title: text.metaTitle };

type Param = string | string[] | undefined;
type Props = { searchParams?: Promise<{ aba?: Param; cursor?: Param; criada?: Param }> };

// The name of each tab in the address
const slugs = { upcoming: undefined, past: "anteriores", canceled: "cancelados" } as const;
const tabs = Object.keys(slugs) as HistoryTab[];

// The tab and where the page starts. Only a cursor, which has no data of anyone
const url = (tab: HistoryTab, cursor?: string) => {
  const query = new URLSearchParams();
  const slug = slugs[tab];
  if (slug) query.set("aba", slug);
  if (cursor) query.set("cursor", cursor);
  return query.size ? `${path}?${query}` : path;
};

export default async function MyAppointmentsPage({ searchParams }: Props) {
  const token = await readAccessToken(); // before the database: see entrar/page.tsx
  const now = new Date();
  const query = (await searchParams) ?? {};
  const account = await findProfile(getDb(), token, now);
  // Called, not rendered: one component per request, with everything read here
  return account ? History({ token, now, ...query }) : PhoneList({ token, now });
}

type Who = { token: string | undefined; now: Date };

// The access of a phone: what is still to come
async function PhoneList({ token, now }: Who) {
  const result = await listCustomerAppointments(getDb(), token, now);
  if (result.status === "no_access") accessEnded();

  return (
    <CustomerShell>
      <h1>{text.title}</h1>
      {result.appointments.length ? (
        <List items={result.appointments} linked />
      ) : (
        <p>{text.empty}</p>
      )}
      <section aria-labelledby="keep-title" className={styles.keep}>
        <h2 id="keep-title">{text.keepTitle}</h2>
        <p>{text.keepText}</p>
        <Link href="/criar-conta" prefetch={false} className="button button-outline">
          {text.createAccount}
        </Link>
      </section>
      <Actions />
    </CustomerShell>
  );
}

type HistoryProps = Who & { aba?: Param; cursor?: Param; criada?: Param };

async function History({ token, now, aba, cursor, criada }: HistoryProps) {
  const tab = tabs.find((name) => slugs[name] === aba) ?? "upcoming";
  const result = await listHistory(getDb(), token, { tab, after: cursor }, now);
  if (result.status === "no_access") accessEnded();
  const first = !isCursor(cursor);
  const upcoming = tab === "upcoming";

  // The links do not prefetch: each one would read a list that may never be opened
  return (
    <CustomerShell>
      <h1>{text.title}</h1>
      {criada === "1" ? <FocusedNote className={styles.done}>{text.created}</FocusedNote> : null}
      <nav aria-label={text.tabsLabel} className={tabStyles.tabs}>
        {/* Another tab starts from its first page */}
        {tabs.map((name) => (
          <Link
            key={name}
            href={url(name)}
            prefetch={false}
            aria-current={name === tab ? "true" : undefined}
          >
            {text.tabs[name]}
          </Link>
        ))}
      </nav>
      {/* Only what is still to come has a page (R40) */}
      {result.items.length ? (
        <List items={result.items} linked={upcoming} past={tab === "past"} />
      ) : (
        <p className={register.empty}>{first ? text.emptyTabs[tab] : text.noMore}</p>
      )}
      {result.older ? (
        <p>
          <Link href={url(tab, result.older)} prefetch={false} className="link-tap">
            {upcoming ? text.farther : text.older}
          </Link>
        </p>
      ) : null}
      {first ? null : (
        <p>
          <Link href={url(tab)} prefetch={false} className="link-tap">
            {upcoming ? text.nearest : text.newest}
          </Link>
        </p>
      )}
      <Actions account />
    </CustomerShell>
  );
}

type ListProps = { items: (CustomerItem | HistoryItem)[]; linked?: boolean; past?: boolean };

function List({ items, linked, past }: ListProps) {
  return (
    <ul className={register.list}>
      {items.map((item) => {
        // R99: what has no result yet shows no state
        const status = "status" in item ? item.status : undefined;
        return (
          <li key={item.id} className={register.row}>
            <span className={register.info}>
              <span className={register.name}>{text.item(item.serviceName, item.barberName)}</span>{" "}
              <span>
                {text.when(dict.booking.longDate(weekdayOf(item.date), item.date), item.time)}
              </span>{" "}
              <span>{formatShortPrice(item.priceCents)}</span>
              {status && !(past && status === "scheduled") ? (
                <>
                  {" "}
                  <AppointmentStatus status={status} label={text.statuses[status]} />
                </>
              ) : null}
            </span>
            {linked ? (
              <Link href={`${path}/${item.id}`} prefetch={false} className="link-tap">
                {text.see}
              </Link>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function Actions({ account = false }) {
  return (
    <>
      <p>
        <Link href="/agendar" className="button">
          {text.book}
        </Link>
      </p>
      {account ? (
        <p>
          <Link href="/minha-conta" prefetch={false} className="link-tap">
            {text.account}
          </Link>
        </p>
      ) : null}
      <form action={signOutCustomerAction}>
        <button type="submit" className="link-tap">
          {text.signOut}
        </button>
      </form>
      <RefreshOnReturn />
    </>
  );
}
