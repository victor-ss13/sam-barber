import Link from "next/link";
import { connection } from "next/server";
import { BarberPole } from "@/components/BarberPole";
import { Brand } from "@/components/Brand";
import { DemoEntry } from "@/components/DemoEntry";
import { FixedBooking } from "@/components/FixedBooking";
import { FocusedNote } from "@/components/FocusedNote";
import styles from "@/components/Home.module.scss";
import { HomeMenu } from "@/components/HomeMenu";
import { SeenOnce } from "@/components/SeenOnce";
import { site } from "@/config/site";
import { locales, rootLocale } from "@/i18n/locales";
import { listOfferedBarbers, listOfferedServices } from "@/server/booking/offer";
import { formatShortPrice } from "@/server/catalog/money";
import { getDb } from "@/server/db/client";
import { isDemoMode } from "@/server/env";

const { dict } = locales[rootLocale];
const text = dict.home;

type Props = { searchParams?: Promise<{ visita?: string | string[] }> };

export default async function Home({ searchParams }: Props = {}) {
  // The lists come from the database at each visit, never from the build
  await connection();
  const demo = isDemoMode(); // R31 and R105
  // Set when the access of a visitor ended in the middle of the use
  const ended = demo && (await searchParams)?.visita === "encerrada";
  // The reads of /agendar (R61): only what the public may see
  const [services, barbers] = await Promise.all([
    listOfferedServices(getDb()),
    listOfferedBarbers(getDb()),
  ]);

  const links = [
    { href: "#servicos", label: text.links.services },
    ...(barbers.length ? [{ href: "#barbeiros", label: text.links.barbers }] : []),
    { href: "#onde", label: text.links.place },
  ];
  const nav = (
    <>
      {links.map(({ href, label }) => (
        <a key={href} href={href} className="link-tap">
          {label}
        </a>
      ))}
      <Link href="/entrar" prefetch={false} className="link-tap">
        {text.mine}
      </Link>
    </>
  );
  const book = (
    <Link href="/agendar" className="button" data-book>
      {text.book}
    </Link>
  );

  return (
    <>
      <header className={`container ${styles.header}`}>
        <Brand />
        <nav aria-label={text.navLabel} className={styles.links}>
          {nav}
        </nav>
        <div className={styles.actions}>
          <nav aria-label={text.navLabel} className={styles.phoneNav}>
            <HomeMenu label={text.menu}>{nav}</HomeMenu>
          </nav>
          <div className={styles.headerBook}>{book}</div>
        </div>
      </header>

      <main id="main">
        {ended ? (
          <div className="container">
            <FocusedNote className={styles.ended}>{dict.demoEntry.ended}</FocusedNote>
          </div>
        ) : null}
        <div className={`container ${styles.hero}`}>
          <div>
            <h1>
              {text.title.map((sentence) => (
                <span key={sentence}>{sentence} </span>
              ))}
            </h1>
            <p>{text.support}</p>
            <div className={styles.buttons}>
              <div id="book-first">{book}</div>
              <a href="#servicos" className="button button-outline">
                {text.seeServices}
              </a>
            </div>
          </div>
          <section id="servicos" aria-labelledby="services-title">
            <h2 id="services-title">{text.services}</h2>
            {services.length ? (
              <ul className={styles.prices}>
                {services.map((item) => (
                  <li key={item.id}>
                    <Link href={`/agendar?servico=${item.id}`} prefetch={false} data-book>
                      <span className={styles.service}>
                        <span>{item.name}</span>{" "}
                        <span className={styles.details}>
                          {dict.booking.minutes(item.durationMinutes)}
                        </span>
                      </span>{" "}
                      <span className={styles.price}>{formatShortPrice(item.priceCents)}</span>
                      <Arrow />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{text.noServices}</p>
            )}
          </section>
        </div>

        {barbers.length ? (
          <section id="barbeiros" aria-labelledby="barbers-title" className={styles.section}>
            <div className="container">
              <h2 id="barbers-title">{text.barbers}</h2>
              <ul className={styles.barbers}>
                {barbers.map((item) => (
                  <li key={item.id}>
                    <span className={styles.initial} aria-hidden="true">
                      {[...item.name][0]}
                    </span>
                    <div>
                      <h3>{item.name}</h3>
                      <p>{text.days(item.days)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ) : null}

        <section aria-labelledby="how-title" className={styles.section}>
          <div className="container">
            <h2 id="how-title">{text.how}</h2>
            <ol className={styles.steps}>
              {text.steps.map((step) => (
                <li key={step.title}>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="onde" aria-labelledby="place-title" className={styles.section}>
          <div className="container">
            <h2 id="place-title">{text.place}</h2>
            <div>
              <p>{text.hours}</p>
              <p>{text.address}</p>
            </div>
          </div>
        </section>

        <section aria-label={text.closing} className={styles.closing}>
          <SeenOnce>
            <div className="container">
              <BarberPole variant="large" />
              <div className={styles.closingCopy}>
                <p className={styles.wordmark}>{site.name}</p>
                <div id="book-last">{book}</div>
              </div>
            </div>
          </SeenOnce>
        </section>
      </main>

      <footer className={`container ${styles.footer}`}>
        <p>{text.footer}</p>
        {demo ? (
          <div className={styles.demo}>
            <p>{dict.demoEntry.line}</p>
            <DemoEntry
              buttons={[
                { role: "admin", label: dict.demoEntry.admin },
                { role: "barber", label: dict.demoEntry.barber },
              ]}
              failed={dict.demoEntry.failed}
              buttonClassName="button button-outline"
              className={styles.demoButtons}
            />
          </div>
        ) : null}
      </footer>
      <FixedBooking label={text.book} />
    </>
  );
}

function Arrow() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M3 10h13M11 5l5 5-5 5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
