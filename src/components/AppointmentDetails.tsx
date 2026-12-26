"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { CancelAnswer } from "@/app/(default)/agendamento/actions";
import type { AppointmentView } from "@/app/(default)/agendamento/view";
import { AppointmentStatus } from "@/components/AppointmentStatus";
import { CheckIcon } from "@/components/CheckIcon";
import { ErrorMessage } from "@/components/ErrorMessage";
import type { Dictionary } from "@/i18n/pt";
import styles from "./Booking.module.scss";

type AppointmentDetailsProps = {
  initial: AppointmentView;
  cancel: () => Promise<CancelAnswer>;
  labels: Dictionary["appointment"]["details"];
};

export function AppointmentDetails({ initial, cancel, labels }: AppointmentDetailsProps) {
  const [{ view, message }, setAnswer] = useState<{ view: AppointmentView; message?: string }>({
    view: initial,
  });
  const [lostAnswers, setLostAnswers] = useState(0);
  const [pending, startTransition] = useTransition();
  const sending = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const problem = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const { below } = view;

  // The button that had the focus may be gone: it goes to what changed
  useEffect(() => {
    if (view !== initial) page.current?.querySelector<HTMLElement>("[data-news]")?.focus();
  }, [view, initial]);
  useEffect(() => {
    if (lostAnswers) problem.current?.focus();
  }, [lostAnswers]);

  function open() {
    setLostAnswers(0);
    dialog.current?.showModal();
    // The browser would choose the first button, which cancels
    keep.current?.focus();
  }

  function confirm() {
    // A second click arrives before "pending" is on the screen
    if (sending.current) return;
    sending.current = true;
    startTransition(async () => {
      try {
        const answer = await cancel();
        // The appointment is gone: the page itself shows the 404
        if (answer.status === "not_found") return window.location.reload();
        dialog.current?.close();
        setAnswer(answer);
      } catch (error) {
        // The entrance, when the access of the customer ended: an answer, not a lost one
        unstable_rethrow(error);
        setLostAnswers((count) => count + 1);
      } finally {
        sending.current = false;
      }
    });
  }

  const focusOn = message
    ? "message"
    : view.notice
      ? "notice"
      : below?.kind === "too_late"
        ? "deadline"
        : "status";
  const target = (place: typeof focusOn) =>
    place === focusOn ? { "data-news": true, tabIndex: -1 } : {};

  return (
    <div ref={page}>
      {message ? (
        <p className={styles.done} {...target("message")}>
          <CheckIcon />
          {message}
        </p>
      ) : null}
      {view.notice ? <p {...target("notice")}>{view.notice}</p> : null}
      <dl className={styles.facts}>
        {view.facts.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
        <div>
          <dt>{labels.status}</dt>
          <dd {...target("status")}>
            <AppointmentStatus status={view.status} label={view.statusLabel} />
          </dd>
        </div>
      </dl>

      {below?.kind === "book_again" ? (
        // Not <Link>: its request in advance would carry the address of this page, with the code
        <a href="/agendar" className="button">
          {labels.bookAgain}
        </a>
      ) : null}

      {below?.kind === "too_late" ? (
        <>
          <p {...target("deadline")}>{below.text}</p>
          <p className={styles.phone}>
            <PhoneIcon />
            {labels.phone}
          </p>
          <p className={styles.details}>{labels.phoneNote}</p>
        </>
      ) : null}

      {below?.kind === "cancel" ? (
        <>
          <p>{below.deadline}</p>
          <noscript>
            <p>{labels.noScript}</p>
          </noscript>
          <button type="button" className="button button-outline" onClick={open}>
            {labels.cancel}
          </button>
          <dialog
            ref={dialog}
            className={styles.dialog}
            aria-labelledby="cancel-title"
            aria-describedby="cancel-question"
            onCancel={(event) => {
              if (pending) event.preventDefault();
            }}
          >
            <h2 id="cancel-title">{labels.title}</h2>
            <p id="cancel-question">{below.question}</p>
            <div ref={problem} tabIndex={-1}>
              <ErrorMessage>{lostAnswers && !pending ? labels.unknown : undefined}</ErrorMessage>
            </div>
            <div className={styles.actions}>
              <button type="button" className="button" aria-disabled={pending} onClick={confirm}>
                {pending ? labels.pending : labels.cancel}
              </button>
              <button
                ref={keep}
                type="button"
                className="button button-outline"
                aria-disabled={pending}
                onClick={() => {
                  if (!pending) dialog.current?.close();
                }}
              >
                {labels.keep}
              </button>
            </div>
            <p role="status" className="sr-only">
              {pending ? labels.pending : ""}
            </p>
          </dialog>
        </>
      ) : null}
    </div>
  );
}

function PhoneIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M4 2.5h3l1.5 4-2 1.5a10 10 0 0 0 5.5 5.5l1.5-2 4 1.5v3a1.5 1.5 0 0 1-1.6 1.5A14 14 0 0 1 2.5 4.1 1.5 1.5 0 0 1 4 2.5z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
