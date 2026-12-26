import type { Metadata } from "next";
import { redirect, RedirectType } from "next/navigation";
import { accessEnded, readAccessToken } from "@/app/_auth/customer-access";
import { CustomerShell } from "@/components/CustomerShell";
import { PersonForm } from "@/components/PersonForm";
import { locales, rootLocale } from "@/i18n/locales";
import { formatPhone, randomExampleEmail } from "@/server/booking/customer";
import { findAccess } from "@/server/customer/access";
import { getDb } from "@/server/db/client";
import { createAccountAction } from "./actions";

const { dict } = locales[rootLocale];
const text = dict.customer.create;
const { fields, exampleNotice } = dict.booking.customer;

export const metadata: Metadata = { title: text.metaTitle };

export default async function CreateAccountPage() {
  const token = await readAccessToken(); // before the database: see entrar/page.tsx
  const access = await findAccess(getDb(), token, new Date());
  if (!access) accessEnded();
  if (access.kind === "account") redirect("/meus-horarios", RedirectType.replace);

  return (
    <CustomerShell>
      <h1>{text.title}</h1>
      <PersonForm
        action={createAccountAction}
        phone={{ label: text.phone, value: formatPhone(access.phone) }}
        initial={{ ...dict.booking.example, email: randomExampleEmail() }} // R33
        labels={{
          fields,
          exampleNotice,
          submit: text.submit,
          pending: text.pending,
          unknown: dict.customer.entry.unknown,
          noScript: dict.customer.account.noScript,
        }}
      />
    </CustomerShell>
  );
}
