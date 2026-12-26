import type { Metadata } from "next";
import { requireAccount } from "@/app/_auth/require-account";
import { AccountPage } from "@/components/AccountPage";
import { EmailForm } from "@/components/EmailForm";
import { locales, rootLocale } from "@/i18n/locales";
import { confirmEmailAction, requestEmailChangeAction } from "../actions";

const { dict } = locales[rootLocale];
const { entry, account: text } = dict.customer;

export const metadata: Metadata = { title: text.metaTitle(text.email) };

export default async function EmailPage() {
  const { email, emailConfirmed } = await requireAccount();
  const title = emailConfirmed ? text.changeEmail : email ? text.confirmEmail : text.addEmail;
  const { emailHint, sending, codeTitle, emailCodeText, code, again, againIn, unknown } = entry;

  return (
    <AccountPage>
      <EmailForm
        request={requestEmailChangeAction}
        confirm={confirmEmailAction}
        title={title}
        // A confirmed one is replaced by another: nothing to prove about the same
        initial={emailConfirmed ? "" : (email ?? "")}
        simulated={dict.booking.simulated.email}
        labels={{
          ...{ emailHint, sending, codeTitle, emailCodeText, code, again, againIn, unknown },
          email: entry.email,
          send: entry.send,
          confirm: text.confirm,
          confirming: text.confirming,
          noScript: text.noScript,
        }}
      />
    </AccountPage>
  );
}
