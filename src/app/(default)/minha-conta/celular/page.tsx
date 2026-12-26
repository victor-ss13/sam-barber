import type { Metadata } from "next";
import { requireAccount } from "@/app/_auth/require-account";
import { AccountPage } from "@/components/AccountPage";
import { PhoneForm } from "@/components/PhoneForm";
import { locales, rootLocale } from "@/i18n/locales";
import { changePhoneAction, requestPhoneChangeAction } from "../actions";

const { dict } = locales[rootLocale];
const { entry, account: text } = dict.customer;

export const metadata: Metadata = { title: text.metaTitle(text.changePhone) };

export default async function PhonePage() {
  const { emailConfirmed } = await requireAccount();
  const { changePhone, newPhone, where, whereOptions, sendCodes, codesTitle, newCode } = text;
  const { proofCodes, simulatedNew, simulatedProof, againBoth, againBothIn } = text;
  const { confirm, confirming, noScript } = text;

  return (
    <AccountPage>
      <PhoneForm
        request={requestPhoneChangeAction}
        change={changePhoneAction}
        byEmail={emailConfirmed}
        labels={{
          ...{ changePhone, newPhone, where, whereOptions, sendCodes, codesTitle, newCode },
          ...{ proofCodes, simulatedNew, simulatedProof, againBoth, againBothIn },
          ...{ confirm, confirming, noScript },
          hint: entry.phoneHint,
          sending: entry.sending,
          unknown: entry.unknown,
        }}
      />
    </AccountPage>
  );
}
