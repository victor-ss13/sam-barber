import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/app/_auth/require-role";
import { PasswordForm } from "@/components/PasswordForm";
import { StaffHeader } from "@/components/StaffHeader";
import { locales, rootLocale } from "@/i18n/locales";
import { staffRoles } from "@/server/auth/roles";

const { dict } = locales[rootLocale];
const text = dict.password;

export const metadata: Metadata = { title: text.metaTitle };

export default async function PasswordPage() {
  const { status, role } = await requireRole(staffRoles, "/equipe/senha", {
    duringPasswordChange: true,
  });
  const provisional = status === "password_change_required";

  return (
    <>
      <StaffHeader role={role === "admin" ? "admin" : "barber"} onlySignOut={provisional} />
      <main id="main" className="container page">
        {/* With a provisional password every other page leads back here: no link to them */}
        {provisional ? null : (
          <Link href="/equipe" className="link-tap">
            {text.back}
          </Link>
        )}
        <h1 className="page-title">{text.title}</h1>
        {provisional ? <p>{text.provisional}</p> : null}
        <PasswordForm labels={text.form} errors={dict.errors} />
      </main>
    </>
  );
}
