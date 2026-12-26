import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/app/_auth/require-role";
import { StaffHeader } from "@/components/StaffHeader";
import { locales, rootLocale } from "@/i18n/locales";

const { dict } = locales[rootLocale];
const text = dict.barbers;

export const metadata: Metadata = { title: text.notFoundMetaTitle };

// Only reached after requireRole let an admin through
export default async function BarberNotFound() {
  // For the header of who it is: the page above already let this person through
  const { demo } = await requireRole(["admin"], "/equipe/barbeiros", { visitor: true });
  return (
    <>
      <StaffHeader role="admin" demo={demo} current="barbers" />
      <main id="main" className="container page">
        <h1 className="page-title">{text.notFoundTitle}</h1>
        <p>{text.notFoundText}</p>
        <Link href="/equipe/barbeiros" className="link-tap">
          {text.backToList}
        </Link>
      </main>
    </>
  );
}
