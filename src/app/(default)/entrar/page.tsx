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

type Props = { searchParams?: Promise<{ fim?: string | string[]; excluida?: string | string[] }> };

export default async function EntryPage({ searchParams }: Props) {
  // The cookie first: it is what tells the build that this page is made per request, before anything
  // asks for the database, which the build does not have
  const token = await readAccessToken();
  if (await findAccess(getDb(), token, new Date())) redirect("/meus-horarios");
  const { fim, excluida } = (await searchParams) ?? {};
  const notice = excluida === "1" ? text.deleted : fim === "1" ? text.ended : undefined;
  // Only texts: a function cannot go to the browser
  const { title, phone, phoneHint, send, sending, codeTitle, codeText, code } = text;
  const { enter, entering, again, againIn, unknown, noScript } = text;
  const { byEmail, byPhone, emailText, email, emailHint, emailCodeText } = text;

  return (
    <>
      <BookingHeader backToSite={dict.booking.backToSite} />
      <main id="main" className={`container page ${styles.booking}`}>
        <EntryForm
          request={requestCodeAction}
          verify={verifyCodeAction}
          notice={notice}
          simulated={{
            phone: dict.booking.simulated.whatsapp,
            email: dict.booking.simulated.email,
          }}
          labels={{
            ...{ title, text: text.text, phone, phoneHint, send, sending, codeTitle, codeText },
            ...{ code, enter, entering, again, againIn, unknown, noScript },
            ...{ byEmail, byPhone, emailText, email, emailHint, emailCodeText },
          }}
        />
      </main>
    </>
  );
}
