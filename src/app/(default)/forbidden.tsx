import { SignOutButton } from "@/components/SignOutButton";
import { locales, rootLocale } from "@/i18n/locales";

const { dict } = locales[rootLocale];

export default function Forbidden() {
  return (
    <main id="main" className="container page">
      <h1>{dict.forbidden.title}</h1>
      <p>{dict.forbidden.text}</p>
      <SignOutButton label={dict.staff.signOut} failed={dict.staff.signOutFailed} />
    </main>
  );
}
