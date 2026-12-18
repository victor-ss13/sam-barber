import type { Metadata } from "next";
import { site } from "@/config/site";
import { locales, type Locale } from "./locales";

export function pageMetadata(locale: Locale): Metadata {
  const { title, description } = locales[locale].dict.meta;

  return {
    title,
    description,
    robots: site.preview ? { index: false, follow: false } : undefined,
  };
}
