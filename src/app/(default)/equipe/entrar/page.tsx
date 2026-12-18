import type { Metadata } from "next";
import { LoginForm } from "@/components/LoginForm";
import { locales, rootLocale } from "@/i18n/locales";

const { dict } = locales[rootLocale];

export const metadata: Metadata = { title: dict.login.metaTitle };

export default function LoginPage() {
  return (
    <main id="main" className="container page">
      <h1>{dict.login.title}</h1>
      <LoginForm labels={dict.login} errors={dict.errors} />
    </main>
  );
}
