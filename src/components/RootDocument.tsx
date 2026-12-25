// The <html> shared by every root layout and by the error pages: only the language changes.
import { Barlow, Barlow_Condensed } from "next/font/google";
import type { ReactNode } from "react";
import "@/styles/globals.scss";

const barlow = Barlow({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-barlow",
});

const barlowCondensed = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["600"],
  variable: "--font-barlow-condensed",
});

type RootDocumentProps = {
  lang: string;
  labels: { skipToContent: string; demoRegion: string; demoNotice: string };
  children: ReactNode;
};

export function RootDocument({ lang, labels, children }: RootDocumentProps) {
  return (
    <html
      lang={lang}
      data-scroll-behavior="smooth"
      className={`${barlow.variable} ${barlowCondensed.variable}`}
    >
      <body>
        {/* First element of every page */}
        <div className="demo-band" role="region" aria-label={labels.demoRegion}>
          {labels.demoNotice}
        </div>
        {/* First focusable element. Every page needs <main id="main"> */}
        <a className="skip-link" href="#main">
          {labels.skipToContent}
        </a>
        {children}
      </body>
    </html>
  );
}
