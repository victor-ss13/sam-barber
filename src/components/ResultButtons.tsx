"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import type { ActionAnswer } from "@/app/(default)/equipe/agenda/actions";
import { ErrorMessage } from "@/components/ErrorMessage";
import type { Dictionary } from "@/i18n/pt";
import { useSetNews } from "./AppointmentNews";
import styles from "./Booking.module.scss";

export type ResultChoice = {
  label: string;
  filled?: boolean;
  result: "completed" | "no_show";
  done: string;
  send: () => Promise<ActionAnswer>;
};

type ResultButtonsProps = {
  choices: ResultChoice[];
  labels: Pick<
    Dictionary["agenda"]["details"],
    "changed" | "tooEarly" | "pending" | "unknown" | "noScript"
  >;
  children?: ReactNode; // the link to the cancellation
};

// The page gives it the state as "key": a new state starts it again, without the old error
export function ResultButtons({ choices, labels, children }: ResultButtonsProps) {
  const setNews = useSetNews();
  const [lostAnswers, setLostAnswers] = useState(0);
  const [sent, setSent] = useState("");
  const [pending, startTransition] = useTransition();
  const sending = useRef(false);
  const problem = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (lostAnswers) problem.current?.focus();
  }, [lostAnswers]);

  function choose({ label, result, done, send }: ResultChoice) {
    // A second click arrives before "pending" is on the screen
    if (sending.current) return;
    sending.current = true;
    setSent(label);
    setNews(null);
    startTransition(async () => {
      try {
        const { status } = await send();
        // "not_found" has no message: the page, already read again, is the 404
        if (status === "done") setNews({ text: done, about: result });
        if (status === "state_changed") setNews({ text: labels.changed });
        if (status === "too_early") setNews({ text: labels.tooEarly });
      } catch (error) {
        // The login page or the 403, when the session ended: an answer, not a lost one
        unstable_rethrow(error);
        setLostAnswers((count) => count + 1);
      } finally {
        sending.current = false;
      }
    });
  }

  return (
    <>
      <noscript>
        <p>{labels.noScript}</p>
      </noscript>
      <div ref={problem} tabIndex={-1}>
        <ErrorMessage>{lostAnswers && !pending ? labels.unknown : undefined}</ErrorMessage>
      </div>
      <div className={styles.actions}>
        {choices.map((choice) => (
          <button
            key={choice.label}
            type="button"
            className={choice.filled ? "button" : "button button-outline"}
            aria-disabled={pending}
            onClick={() => choose(choice)}
          >
            {pending && sent === choice.label ? labels.pending : choice.label}
          </button>
        ))}
        {children}
      </div>
      <p role="status" className="sr-only">
        {pending ? labels.pending : ""}
      </p>
    </>
  );
}
