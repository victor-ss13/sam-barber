import { pt, type Dictionary } from "@/i18n/pt";

// To add a language: add it here, write its dictionary and add app/[lang]/
export type Locale = "pt";

type LocaleInfo = {
  dict: Dictionary;
  htmlLang: string;
};

// The language served at "/"
export const rootLocale: Locale = "pt";

export const locales: Record<Locale, LocaleInfo> = {
  pt: { dict: pt, htmlLang: "pt-BR" },
};
