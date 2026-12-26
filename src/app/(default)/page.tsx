import Link from "next/link";
import { locales, rootLocale } from "@/i18n/locales";

const { dict } = locales[rootLocale];

// Placeholder: the real home page comes with the feature slices
export default function Home() {
  return (
    <main id="main" className="container page">
      <h1>{dict.home.title}</h1>
      <Link href="/agendar" className="button">
        {dict.home.book}
      </Link>
      <p>
        <Link href="/entrar" prefetch={false} className="link-tap">
          {dict.home.mine}
        </Link>
      </p>
    </main>
  );
}
