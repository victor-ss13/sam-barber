"use client";

import { ErrorView } from "@/components/ErrorView";
import { locales, rootLocale } from "@/i18n/locales";

const { dict } = locales[rootLocale];

export default function ErrorPage({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return <ErrorView labels={dict.errors} code={error.digest} onRetry={retry} />;
}
