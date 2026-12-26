import type { Metadata } from "next";
import Link from "next/link";
import { requireAccount } from "@/app/_auth/require-account";
import styles from "@/components/Booking.module.scss";
import { CustomerShell } from "@/components/CustomerShell";
import { DeleteAccount } from "@/components/DeleteAccount";
import { FocusedNote } from "@/components/FocusedNote";
import { RefreshOnReturn } from "@/components/RefreshOnReturn";
import { locales, rootLocale } from "@/i18n/locales";
import { formatPhone } from "@/server/booking/customer";
import { deleteAccountAction } from "./actions";

const { dict } = locales[rootLocale];
const text = dict.customer.account;

export const metadata: Metadata = { title: text.metaTitle(text.title) };

type Props = { searchParams?: Promise<{ feito?: string | string[] }> };

export default async function AccountPage({ searchParams }: Props) {
  const account = await requireAccount();
  const { feito } = (await searchParams) ?? {};
  const done = feito === "nome" || feito === "email" || feito === "celular" ? feito : null;

  const rows = [
    {
      label: text.name,
      value: `${account.firstName} ${account.lastName}`,
      href: "/minha-conta/nome",
      action: text.edit,
    },
    {
      label: text.phone,
      value: formatPhone(account.phone),
      href: "/minha-conta/celular",
      action: text.changePhone,
    },
    {
      label: text.email,
      value: account.email ?? text.noEmail,
      note: account.email && !account.emailConfirmed ? text.unconfirmed : undefined,
      href: "/minha-conta/email",
      action: account.emailConfirmed
        ? text.changeEmail
        : account.email
          ? text.confirmEmail
          : text.addEmail,
    },
  ];

  return (
    <CustomerShell>
      <Link href="/meus-horarios" prefetch={false} className="link-tap">
        {text.back}
      </Link>
      <h1>{text.title}</h1>
      {done ? (
        <FocusedNote key={done} className={styles.done}>
          {text.done[done]}
        </FocusedNote>
      ) : null}
      <ul className={styles.account}>
        {rows.map((row) => (
          <li key={row.label}>
            <span>
              <span className={styles.details}>{row.label}</span> <strong>{row.value}</strong>{" "}
              {row.note ? <span className={styles.unconfirmed}>{row.note}</span> : null}
            </span>
            <Link href={row.href} prefetch={false} className="link-tap">
              {row.action}
            </Link>
          </li>
        ))}
      </ul>
      <p>{text.recover}</p>
      <DeleteAccount action={deleteAccountAction} labels={text.remove} />
      <RefreshOnReturn />
    </CustomerShell>
  );
}
