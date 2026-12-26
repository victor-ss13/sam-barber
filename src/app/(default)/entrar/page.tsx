import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { readAccessToken } from "@/app/_auth/customer-access";
import styles from "@/components/Booking.module.scss";
import { BookingHeader } from "@/components/BookingHeader";
import { EntryForm } from "@/components/EntryForm";
import { locales, rootLocale } from "@/i18n/locales";
import { findAccess } from "@/server/customer/access";
import { getDb } from "@/server/db/client";
import { requestCodeAction, verifyCodeAction } from "./actions";

const { dict } = locales[rootLocale];
const text = dict.customer.entry;

export const metadata: Metadata = { title: text.metaTitle };

type Props = { searchParams?: Promise<{ fim?: string | string[] }> };

export default async function EntryPage({ searchParams }: Props) {
  if (await findAccess(getDb(), await readAccessToken(), new Date())) redirect("/meus-horarios");
  const ended = (await searchParams)?.fim === "1";
  // Only texts: a function cannot go to the browser
  const { title, phone, phoneHint, send, sending, codeTitle, codeText, code } = text;
  const { enter, entering, again, againIn, unknown, noScript } = text;

  return (
    <>
      <BookingHeader backToSite={dict.booking.backToSite} />
      <main id="main" className={`container page ${styles.booking}`}>
        <EntryForm
          request={requestCodeAction}
          verify={verifyCodeAction}
          ended={ended}
          simulated={dict.booking.simulated.whatsapp}
          labels={{
            ...{ title, text: text.text, phone, phoneHint, send, sending, codeTitle, codeText },
            ...{ code, enter, entering, again, againIn, unknown, noScript, ended: text.ended },
          }}
        />
      </main>
    </>
  );
}
