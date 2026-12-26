// The booking by the staff (R9, R81 to R83). The choices stay in the address, as in /agendar.
import type { Metadata } from "next";
import Link from "next/link";
import { requireViewer } from "@/app/_auth/require-viewer";
import { staffRoles } from "@/server/auth/roles";
import styles from "@/components/Booking.module.scss";
import { BookingForm } from "@/components/BookingForm";
import { BookingNotice } from "@/components/BookingMemory";
import { BookingProgress } from "@/components/BookingProgress";
import { BarberStep, ServiceStep, TimeStep } from "@/components/BookingSteps";
import { StaffHeader } from "@/components/StaffHeader";
import { locales, rootLocale } from "@/i18n/locales";
import { isDate, weekdayOf } from "@/server/booking/calendar";
import { formatPhone, randomExamplePhone } from "@/server/booking/customer";
import { formatShortPrice } from "@/server/catalog/money";
import { isId } from "@/server/input";
import { readChoice, type Choices } from "../../../agendar/load-step";
import { newBookingHref as url } from "../../agenda-view";
import { staffBookAction } from "./actions";
import { loadStaffStep, type StaffStep } from "./load-step";

const { booking, agenda } = locales[rootLocale].dict;
const text = agenda.booking;
const path = url();

type Param = string | string[] | undefined;
type Props = {
  searchParams: Promise<{
    servico?: Param;
    barbeiro?: Param;
    dia?: Param;
    hora?: Param;
    passo?: Param;
  }>;
};

async function readRequest(searchParams: Props["searchParams"]) {
  const viewer = await requireViewer(path, staffRoles, "visitor");
  const params = await searchParams;
  const choices: Choices = {
    serviceId: readChoice(params.servico),
    // A barber does not choose, so what the address says is not even read
    barberId: viewer.role === "admin" ? readChoice(params.barbeiro) : undefined,
    date: readChoice(params.dia),
    time: readChoice(params.hora),
    back: readChoice(params.passo),
  };
  return { viewer, choices, step: await loadStaffStep(viewer, choices) };
}

// A barber has no step of the barber: the time is their second one
const numbers = {
  admin: { 1: 1, 2: 2, 3: 3, 4: 4 },
  barber: { 1: 1, 2: 2, 3: 2, 4: 3 },
} as const;
const titleOf = (step: StaffStep) => text.titles[step.step === "no_hours" ? 3 : step.step];

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { step } = await readRequest(searchParams);
  return { title: text.metaTitle(titleOf(step)) };
}

export default async function NewBookingPage({ searchParams }: Props) {
  const { viewer, choices, step } = await readRequest(searchParams);
  const { role } = viewer;
  const total = role === "admin" ? 4 : 3;
  const current = numbers[role][step.step === "no_hours" ? 3 : step.step];
  const progress = { current, total, label: booking.progress(current, total) };
  // What came from the agenda, or was already chosen, and goes on from step to step. Only values
  // with the right shape go back into an address
  const day: Record<string, string> =
    choices.date !== undefined && isDate(choices.date) ? { dia: choices.date } : {};
  const barber: Record<string, string> =
    choices.barberId !== undefined && isId(choices.barberId) ? { barbeiro: choices.barberId } : {};

  return (
    <>
      <StaffHeader role={role} demo={viewer.demo} current="agenda" />
      <main id="main" className={`container page ${styles.booking}`}>
        {step.step === 4 ? (
          <CustomerStep {...step} role={role} progress={progress} />
        ) : (
          <>
            <BookingProgress {...progress} />
            <Back step={step} day={day} barber={barber} />
            <h1 className="page-title">{titleOf(step)}</h1>
            {step.step === 1 || step.step === 2 ? <BookingNotice step={step.step} /> : null}
            {step.step === 1 ? (
              <ServiceStep
                {...step}
                path={path}
                // "passo=2": the barber of the agenda is shown marked, not skipped
                previous={{ ...day, ...barber, ...(barber.barbeiro ? { passo: "2" } : {}) }}
                chosen={choices.serviceId}
                empty={text.noServices[role]}
              />
            ) : null}
            {step.step === 2 ? (
              <BarberStep
                {...step}
                path={path}
                previous={{ servico: step.service.id, ...day }}
                chosen={choices.barberId}
                empty={text.noBarbers}
              />
            ) : null}
            {step.step === 3 ? (
              <TimeStep
                {...step}
                step={3}
                path={path}
                previous={{
                  servico: step.service.id,
                  ...(role === "admin" ? { barbeiro: step.barber.id } : {}),
                }}
                asked={choices.date}
                chosen={choices.time}
                empty={
                  role === "admin"
                    ? {
                        message: booking.noTimes(step.barber.name),
                        link: booking.otherBarber,
                        href: url({ servico: step.service.id }),
                      }
                    : { message: text.noOwnTimes, link: text.otherService, href: path }
                }
              />
            ) : null}
            {step.step === "no_hours" ? <p className={styles.notice}>{text.noHours}</p> : null}
          </>
        )}
      </main>
    </>
  );
}

function Back({
  step,
  day,
  barber,
}: {
  step: StaffStep;
  day: Record<string, string>;
  barber: Record<string, string>;
}) {
  if (step.step === 1 || step.step === 4) return null;
  const href =
    step.step === "no_hours"
      ? url({ ...day, passo: "1" })
      : step.step === 2
        ? url({ servico: step.service.id, ...day, ...barber, passo: "1" })
        : url({
            servico: step.service.id,
            ...day,
            ...barber,
            // For a barber the step before the time is the service
            passo: barber.barbeiro ? "2" : "1",
          });
  return (
    <Link href={href} className="link-tap">
      {booking.back}
    </Link>
  );
}

function CustomerStep({
  service,
  barber,
  date,
  time,
  shortNotice,
  role,
  progress,
}: Extract<StaffStep, { step: 4 }> & {
  role: "admin" | "barber";
  progress: { current: number; total: number; label: string };
}) {
  const own: { barbeiro?: string } = role === "admin" ? { barbeiro: barber.id } : {};
  const choices = { servico: service.id, ...own, dia: date, hora: time };
  return (
    <BookingForm
      key={Object.values(choices).join()} // another choice starts with its own price and notice
      action={staffBookAction}
      choices={choices}
      // R33 and R66. No code of a link: the staff never has it (R83)
      initial={{ ...booking.example, phone: formatPhone(randomExamplePhone()), email: "" }}
      summary={booking.fullSummary(
        service.name,
        barber.name,
        booking.longDate(weekdayOf(date), date),
        time,
      )}
      seen={{
        priceCents: service.priceCents,
        durationMinutes: service.durationMinutes,
        price: formatShortPrice(service.priceCents),
      }}
      shortNotice={shortNotice}
      progress={progress}
      backHref={url({ ...choices, passo: "3" })}
      retry={[
        url({ dia: date, ...own }),
        url({ servico: service.id, dia: date }),
        url({ servico: service.id, ...own, dia: date }),
      ]}
      labels={{
        ...booking.customer,
        shortNotice: text.shortNotice,
        title: text.titles[4],
        back: booking.back,
      }}
      confirmation={text.confirmation}
    />
  );
}
