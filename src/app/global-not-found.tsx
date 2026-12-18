// The 404 uses no root layout: it builds its own <html>. Needs experimental.globalNotFound.
import type { Metadata } from "next";
import { RootDocument } from "@/components/RootDocument";
import { locales, rootLocale } from "@/i18n/locales";

const { dict, htmlLang } = locales[rootLocale];

// Next adds noindex to the 404 by itself
export const metadata: Metadata = { title: dict.notFound.metaTitle };

export default function GlobalNotFound() {
  return (
    <RootDocument
      lang={htmlLang}
      labels={{
        skipToContent: dict.a11y.skipToContent,
        demoRegion: dict.demo.label,
        demoNotice: dict.demo.notice,
      }}
    >
      <main id="main" className="container page">
        <h1>{dict.notFound.title}</h1>
        <p>{dict.notFound.text}</p>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- <Link> here would also send JavaScript to the home page */}
        <a href="/">{dict.notFound.home}</a>
      </main>
    </RootDocument>
  );
}
