import type { Metadata } from "next";
import { requireRole } from "@/app/_auth/require-role";
import { SignOutButton } from "@/components/SignOutButton";
import { locales, rootLocale } from "@/i18n/locales";
import { staffRoles } from "@/server/auth/roles";

const { dict } = locales[rootLocale];

export const metadata: Metadata = { title: dict.staff.metaTitle };

export default async function StaffPage() {
  const { role } = await requireRole(staffRoles, "/equipe");

  return (
    <main id="main" className="container page">
      <h1>{dict.staff.title}</h1>
      <p>
        {dict.staff.signedInAs} <strong>{dict.staff.roles[role]}</strong>.
      </p>
      <SignOutButton label={dict.staff.signOut} failed={dict.staff.signOutFailed} />
    </main>
  );
}
