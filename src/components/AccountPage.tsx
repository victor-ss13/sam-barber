// The frame of the pages that change one thing of the account
import Link from "next/link";
import type { ReactNode } from "react";
import { CustomerShell } from "@/components/CustomerShell";
import { locales, rootLocale } from "@/i18n/locales";

export function AccountPage({ children }: { children: ReactNode }) {
  return (
    <CustomerShell>
      <Link href="/minha-conta" prefetch={false} className="link-tap">
        {locales[rootLocale].dict.customer.account.backToAccount}
      </Link>
      {children}
    </CustomerShell>
  );
}
