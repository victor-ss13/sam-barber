import type { Metadata } from "next";
import Link from "next/link";
import { readAccessToken } from "@/app/_auth/customer-access";
import styles from "@/components/Booking.module.scss";
import { BookingForm } from "@/components/BookingForm";
import { BookingNotice } from "@/components/BookingMemory";
import { BookingProgress } from "@/components/BookingProgress";
import { BarberStep, ServiceStep, TimeStep } from "@/components/BookingSteps";
import { locales, rootLocale } from "@/i18n/locales";
import { weekdayOf } from "@/server/booking/calendar";
import { formatPhone, randomExamplePhone } from "@/server/booking/customer";
import { newLinkCode } from "@/server/booking/link-code";
import { formatShortPrice } from "@/server/catalog/money";
import { findProfile, type Profile } from "@/server/customer/account";
import { getDb } from "@/server/db/client";
import { bookAction } from "./actions";
import { loadStep, readChoice, type Choices, type Step } from "./load-step";

const { dict } = locales[rootLocale];
const text = dict.booking;

async function readUrl(searchParams: PageProps<"/agendar">["searchParams"]) {
  const { servico, barbeiro, dia, hora, passo } = await searchParams;
  const choices: Choices = {
    serviceId: readChoice(servico),
    barberId: readChoice(barbeiro),
    date: readChoice(dia),
    time: readChoice(hora),
    back: readChoice(passo),
  };
  return { step: await loadStep(choices), choices };
}

const path = "/agendar";
const url = (choices: Record<string, string>) => `${path}?${new URLSearchParams(choices)}`;

export async function generateMetadata({ searchParams }: PageProps<"/agendar">): Promise<Metadata> {
  const { step } = await readUrl(searchParams);
  return { title: text.metaTitle(text.titles[step.step]) };
}

export default async function BookingPage({ searchParams }: PageProps<"/agendar">) {
  const { step, choices } = await readUrl(searchParams);
  const main = { id: "main", className: `container page ${styles.booking}` };
  if (step.step === 4) {
    const account = await findProfile(getDb(), await readAccessToken(), new Date());
    return (
      <main {...main}>
        <CustomerStep {...step} account={account} />
      </main>
    );
  }

  return (
    <main {...main}>
      <BookingProgress current={step.step} total={4} label={text.progress(step.step, 4)} />
      {step.step === 1 ? null : (
        <Link
          href={
            step.step === 2
              ? url({ servico: step.service.id, passo: "1" })
              : url({ servico: step.service.id, barbeiro: step.barber.id, passo: "2" })
          }
          className="link-tap"
        >
          {text.back}
        </Link>
      )}
      <h1>{text.titles[step.step]}</h1>
      {step.step === 3 ? null : <BookingNotice step={step.step} />}
      {step.step === 1 ? (
        <ServiceStep
          {...step}
          path={path}
          previous={{}}
          chosen={choices.serviceId}
          empty={text.noServices}
        />
      ) : null}
      {step.step === 2 ? (
        <BarberStep
          {...step}
          path={path}
          previous={{ servico: step.service.id }}
          chosen={choices.barberId}
          empty={text.noBarbers}
        />
      ) : null}
      {step.step === 3 ? (
        <TimeStep
          {...step}
          step={3}
          path={path}
          previous={{ servico: step.service.id, barbeiro: step.barber.id }}
          asked={choices.date}
          chosen={choices.time}
          empty={{
            message: text.noTimes(step.barber.name),
            link: text.otherBarber,
            href: url({ servico: step.service.id }),
          }}
        />
      ) : null}
    </main>
  );
}

type CustomerStepProps = Extract<Step, { step: 4 }> & { account: Profile | null };

function CustomerStep(props: CustomerStepProps) {
  const { service, barber, date, time, shortNotice, account } = props;
  const choices = { servico: service.id, barbeiro: barber.id, dia: date, hora: time };
  return (
    <BookingForm
      key={Object.values(choices).join()} // another choice starts with its own price and notice
      action={bookAction}
      choices={choices}
      initial={{
        code: newLinkCode(),
        ...text.example, // R33
        phone: formatPhone(randomExamplePhone()), // R66
        email: "",
        // R100: the data of who is connected, which may be changed for this booking only
        ...(account && {
          firstName: account.firstName,
          lastName: account.lastName,
          email: account.email ?? "",
        }),
      }}
      accountPhone={account ? formatPhone(account.phone) : undefined}
      summary={text.fullSummary(
        service.name,
        barber.name,
        text.longDate(weekdayOf(date), date),
        time,
      )}
      seen={{
        priceCents: service.priceCents,
        durationMinutes: service.durationMinutes,
        price: formatShortPrice(service.priceCents),
      }}
      shortNotice={shortNotice}
      progress={{ current: 4, total: 4, label: text.progress(4, 4) }}
      backHref={url({ ...choices, passo: "3" })}
      retry={[
        path,
        url({ servico: service.id }),
        url({ servico: service.id, barbeiro: barber.id, dia: date }),
      ]}
      labels={{ ...text.customer, title: text.titles[4], back: text.back }}
      confirmation={text.confirmation}
    />
  );
}
