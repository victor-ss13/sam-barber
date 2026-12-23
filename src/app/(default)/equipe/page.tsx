import type { Metadata } from "next";
import Link from "next/link";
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
      <h1 className="page-title">{dict.staff.title}</h1>
      <p>
        {dict.staff.signedInAs} <strong>{dict.staff.roles[role]}</strong>.
      </p>
      {/* Only the admin sees the link. The page behind it checks the role again. */}
      {role === "admin" ? (
        <>
          <p>
            <Link href="/equipe/servicos" className="link-tap">
              {dict.staff.servicesLink}
            </Link>
          </p>
          <p>
            <Link href="/equipe/barbeiros" className="link-tap">
              {dict.staff.barbersLink}
            </Link>
          </p>
        </>
      ) : null}
      <p>
        <Link href="/equipe/senha" className="link-tap">
          {dict.staff.changePasswordLink}
        </Link>
      </p>
      <SignOutButton label={dict.staff.signOut} failed={dict.staff.signOutFailed} />
    </main>
  );
}
