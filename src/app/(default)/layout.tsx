// Root layout of the language served at "/". Its page.tsx sits next to it.
import type { ReactNode } from "react";
import { RootDocument } from "@/components/RootDocument";
import { locales, rootLocale } from "@/i18n/locales";
import { pageMetadata } from "@/i18n/metadata";

const { dict, htmlLang } = locales[rootLocale];

export const metadata = pageMetadata(rootLocale);

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <RootDocument
      lang={htmlLang}
      labels={{
        skipToContent: dict.a11y.skipToContent,
        demoRegion: dict.demo.label,
        demoNotice: dict.demo.notice,
      }}
    >
      {children}
    </RootDocument>
  );
}
