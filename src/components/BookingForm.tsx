"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import type {
  BookingAnswer,
  CustomerField,
  StaffBookingAnswer,
} from "@/app/(default)/agendar/form-state";
import { BarberPole } from "@/components/BarberPole";
import { BookingConfirmation } from "@/components/BookingConfirmation";
import { useBookingMemory, type Draft } from "@/components/BookingMemory";
import { BookingProgress } from "@/components/BookingProgress";
import { ErrorMessage } from "@/components/ErrorMessage";
import { Field } from "@/components/Field";
import { sendBooking } from "@/components/send-booking";
import { StaffConfirmation } from "@/components/StaffConfirmation";
import { Value } from "@/components/Value";
import type { Dictionary } from "@/i18n/pt";
import styles from "./Booking.module.scss";

type Answer = BookingAnswer | StaffBookingAnswer;
type Booked = Extract<Answer, { status: "booked" }>;

type BookingFormProps = {
  action: (formData: FormData) => Promise<Answer>;
  // No barber when a barber of the staff books: it comes from the session
  choices: { servico: string; barbeiro?: string; dia: string; hora: string };
  // No code when the staff books (R83)
  initial: Omit<Draft, "code"> & { code?: string };
  // Who is connected does not type the phone: it is the one of the account (R100)
  accountPhone?: string;
  summary: string; // without the price, which may change (R63)
  seen: { priceCents: number; durationMinutes: number; price: string };
  shortNotice: boolean;
  progress: { current: number; total: number; label: string };
  backHref: string;
  // Where to go when something has to be chosen again, from step 1 to step 3
  retry: readonly [string, string, string];
  labels: Dictionary["booking"]["customer"] & { title: string; back: string };
  confirmation:
    Dictionary["booking"]["confirmation"] | Dictionary["agenda"]["booking"]["confirmation"];
};

type State =
  | { status: "idle" }
  | { status: "unknown" } // the answer never arrived: it may or may not be booked
  | Exclude<Answer, { status: "booked" }>
  | (Booked & { code: string });

const fields = [
  { name: "firstName", type: "text", required: true },
  { name: "lastName", type: "text", required: true },
  { name: "phone", type: "tel", required: true },
  { name: "email", type: "email", required: false },
] satisfies { name: CustomerField; type: string; required: boolean }[];

// The last step and, after the answer of the server, the confirmation in its place
export function BookingForm({
  action,
  choices,
  initial,
  accountPhone,
  summary,
  seen: seenAtFirst,
  shortNotice: shortAtFirst,
  progress,
  backHref,
  retry,
  labels,
  confirmation,
}: BookingFormProps) {
  const router = useRouter();
  const { draft: remembered, setDraft, setNotice } = useBookingMemory();
  // The server draws another phone and code each time it renders: the first ones are kept
  const [first] = useState(initial);
  const draft: Draft = remembered ?? { ...first, code: first.code ?? "" };
  const [seen, setSeen] = useState(seenAtFirst);
  const [shortNotice, setShortNotice] = useState(shortAtFirst);
  const sending = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const message = useRef<HTMLDivElement>(null);

  const [state, formAction, pending] = useActionState<State, FormData>(
    async (_, formData) => {
      // Remembered before sending: if the answer is lost, the next try has the same code (R64),
      // even after going to another step and coming back
      setDraft(draft);
      try {
        const answer = await sendBooking(action, formData);
        if (answer.status === "booked") {
          // The staff books the next one for another customer: nothing of this one stays
          setDraft("nextCode" in answer ? { ...draft, code: answer.nextCode } : null);
          return { ...answer, code: draft.code };
        }
        if (answer.status === "choose_again") {
          setNotice({ step: answer.step, message: answer.message });
          // replace: "back" must not return to the time that was lost
          router.replace(retry[answer.step - 1]);
        }
        if (answer.status === "confirm_again") {
          if (answer.seen) setSeen(answer.seen);
          if (answer.shortNotice) setShortNotice(true);
          if (answer.code) setDraft({ ...draft, code: answer.code });
        }
        return answer;
      } finally {
        sending.current = false;
      }
    },
    { status: "idle" },
  );

  // "Back" after confirming: Next draws again the form it kept, while the address no longer has
  // the time, which the confirmation took out. Sending it again could book once more
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("hora")) {
      window.location.replace(window.location.pathname);
    }
  }, []);

  useEffect(() => {
    if (state.status === "invalid") {
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }
    if (state.status === "confirm_again" || state.status === "unknown") message.current?.focus();
  }, [state]);

  if (state.status === "booked") {
    // Each page gives the words of its own confirmation
    return "agendaHref" in state ? (
      <StaffConfirmation
        {...state}
        labels={confirmation as Dictionary["agenda"]["booking"]["confirmation"]}
      />
    ) : (
      <BookingConfirmation
        {...state}
        labels={confirmation as Dictionary["booking"]["confirmation"]}
      />
    );
  }

  const errors = state.status === "invalid" ? state.errors : {};
  const problem =
    state.status === "unknown"
      ? labels.unknown
      : state.status === "confirm_again"
        ? state.message
        : undefined;
  const hidden = {
    ...choices,
    ...(first.code === undefined ? {} : { codigo: draft.code }),
    ...(accountPhone === undefined ? {} : { conectado: 1 }),
    preco: seen.priceCents,
    duracao: seen.durationMinutes,
    aviso: shortNotice ? 1 : 0,
  };

  return (
    <>
      <BookingProgress {...progress} />
      <Link href={backHref} className="link-tap">
        {labels.back}
      </Link>
      <h1 className="page-title">{labels.title}</h1>
      <p className={styles.summary}>
        {summary} {seen.price}
      </p>
      <form
        ref={form}
        action={formAction}
        noValidate
        autoComplete="off"
        onSubmit={(event) => {
          // A second click arrives before "pending" is on the screen
          if (sending.current) event.preventDefault();
          sending.current = true;
        }}
      >
        <div ref={message} tabIndex={-1}>
          <ErrorMessage>{pending ? undefined : problem}</ErrorMessage>
        </div>
        <p className={styles.example}>{labels.exampleNotice}</p>
        {Object.entries(hidden).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        {fields.map(({ name, type, required }) =>
          name === "phone" && accountPhone !== undefined ? (
            <Value key={name} label={labels.fields.phone} value={accountPhone} />
          ) : (
            <Field
              key={name}
              id={name}
              name={name}
              type={type}
              label={labels.fields[name]}
              error={errors[name]}
              value={draft[name]}
              onChange={(event) => setDraft({ ...draft, [name]: event.target.value })}
              readOnly={pending} // what is on the screen is what was sent
              autoComplete="off"
              aria-required={required || undefined}
            />
          ),
        )}
        {shortNotice ? <p className={styles.notice}>{labels.shortNotice}</p> : null}
        <noscript>
          <p>{labels.noScript}</p>
        </noscript>
        <button type="submit" className={`button ${styles.confirm}`} aria-disabled={pending}>
          {pending ? <BarberPole variant="button" /> : null}
          {pending ? labels.pending : labels.submit}
        </button>
        <p role="status" className="sr-only">
          {pending ? labels.pending : ""}
        </p>
      </form>
    </>
  );
}
