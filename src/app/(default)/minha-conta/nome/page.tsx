import type { Metadata } from "next";
import { requireAccount } from "@/app/_auth/require-account";
import { AccountPage } from "@/components/AccountPage";
import { PersonForm } from "@/components/PersonForm";
import { locales, rootLocale } from "@/i18n/locales";
import { updateNameAction } from "../actions";

const { dict } = locales[rootLocale];
const text = dict.customer.account;
const { fields, exampleNotice } = dict.booking.customer;

export const metadata: Metadata = { title: text.metaTitle(text.nameTitle) };

export default async function NamePage() {
  const { firstName, lastName } = await requireAccount();
  return (
    <AccountPage>
      <h1>{text.nameTitle}</h1>
      <PersonForm
        action={updateNameAction}
        initial={{ firstName, lastName }}
        labels={{
          fields,
          exampleNotice,
          submit: text.save,
          pending: text.saving,
          unknown: dict.customer.entry.unknown,
          noScript: text.noScript,
        }}
      />
    </AccountPage>
  );
}
