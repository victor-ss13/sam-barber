"use client";

// For an error in the root layout itself: it replaces the whole document.
import { ErrorView } from "@/components/ErrorView";
import { RootDocument } from "@/components/RootDocument";
import { locales, rootLocale } from "@/i18n/locales";

const { dict, htmlLang } = locales[rootLocale];

export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <RootDocument
      lang={htmlLang}
      labels={{
        skipToContent: dict.a11y.skipToContent,
        demoRegion: dict.demo.label,
        demoNotice: dict.demo.notice,
      }}
    >
      <title>{dict.errors.title}</title>
      <ErrorView labels={dict.errors} code={error.digest} onRetry={retry} />
    </RootDocument>
  );
}
