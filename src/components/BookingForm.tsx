"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import type { BookingAnswer, CustomerField } from "@/app/(default)/agendar/form-state";
import { BookingConfirmation } from "@/components/BookingConfirmation";
import { useBookingMemory, type Draft } from "@/components/BookingMemory";
import { BookingProgress } from "@/components/BookingProgress";
import { ErrorMessage } from "@/components/ErrorMessage";
import { Field } from "@/components/Field";
import type { Dictionary } from "@/i18n/pt";
import styles from "./Booking.module.scss";

type BookingFormProps = {
  action: (formData: FormData) => Promise<BookingAnswer>;
  choices: { servico: string; barbeiro: string; dia: string; hora: string };
  initial: Draft;
  summary: string; // without the price, which may change (R63)
  seen: { priceCents: number; durationMinutes: number; price: string };
  shortNotice: boolean;
  backHref: string;
  labels: Dictionary["booking"]["customer"] & {
    title: string;
    progress: string;
    back: string;
    confirmation: Dictionary["booking"]["confirmation"];
  };
};

type State =
  | { status: "idle" }
  | { status: "unknown" } // the answer never arrived: it may or may not be booked
  | Exclude<BookingAnswer, { status: "booked" }>
  | (Extract<BookingAnswer, { status: "booked" }> & { code: string });

const fields = [
  { name: "firstName", type: "text", required: true },
  { name: "lastName", type: "text", required: true },
  { name: "phone", type: "tel", required: true },
  { name: "email", type: "email", required: false },
] satisfies { name: CustomerField; type: string; required: boolean }[];

// Step 4 and, after the answer of the server, the confirmation in its place
export function BookingForm({
  action,
  choices,
  initial,
  summary,
  seen: seenAtFirst,
  shortNotice: shortAtFirst,
  backHref,
  labels,
}: BookingFormProps) {
  const router = useRouter();
  const { draft: remembered, setDraft, setNotice } = useBookingMemory();
  // The server draws another phone and code each time it renders: the first ones are kept
  const [first] = useState(initial);
  const draft = remembered ?? first;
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
        const answer = await action(formData);
        if (answer.status === "booked") {
          setDraft({ ...draft, code: answer.nextCode });
          return { ...answer, code: draft.code };
        }
        if (answer.status === "choose_again") {
          const { servico, barbeiro, dia } = choices;
          const kept = [{}, { servico }, { servico, barbeiro, dia }][answer.step - 1];
          setNotice({ step: answer.step, message: answer.message });
          // replace: "back" must not return to the time that was lost
          router.replace(`/agendar?${new URLSearchParams(kept as Record<string, string>)}`);
        }
        if (answer.status === "confirm_again") {
          if (answer.seen) setSeen(answer.seen);
          if (answer.shortNotice) setShortNotice(true);
          if (answer.code) setDraft({ ...draft, code: answer.code });
        }
        return answer;
      } catch {
        return { status: "unknown" };
      } finally {
        sending.current = false;
      }
    },
    { status: "idle" },
  );

  useEffect(() => {
    if (state.status === "invalid") {
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }
    if (state.status === "confirm_again" || state.status === "unknown") message.current?.focus();
  }, [state]);

  if (state.status === "booked") {
    return <BookingConfirmation {...state} labels={labels.confirmation} />;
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
    codigo: draft.code,
    preco: seen.priceCents,
    duracao: seen.durationMinutes,
    aviso: shortNotice ? 1 : 0,
  };

  return (
    <>
      <BookingProgress current={4} total={4} label={labels.progress} />
      <Link href={backHref} className="link-tap">
        {labels.back}
      </Link>
      <h1>{labels.title}</h1>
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
        {fields.map(({ name, type, required }) => (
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
        ))}
        {shortNotice ? <p className={styles.notice}>{labels.shortNotice}</p> : null}
        <noscript>
          <p>{labels.noScript}</p>
        </noscript>
        <button type="submit" className={`button ${styles.confirm}`} aria-disabled={pending}>
          {pending ? labels.pending : labels.submit}
        </button>
        <p role="status" className="sr-only">
          {pending ? labels.pending : ""}
        </p>
      </form>
    </>
  );
}
