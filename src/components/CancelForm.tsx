"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import type { CancelAnswer } from "@/app/(default)/equipe/agenda/actions";
import { ErrorIcon } from "@/components/ErrorIcon";
import { ErrorMessage } from "@/components/ErrorMessage";
import type { Dictionary } from "@/i18n/pt";
import { useSetNews } from "./AppointmentNews";
import styles from "./Booking.module.scss";
import fieldStyles from "./Field.module.scss";

type CancelFormProps = {
  cancel: (reason: string) => Promise<CancelAnswer>;
  back: string;
  labels: Omit<Dictionary["agenda"]["cancel"], "text">;
  changed: string;
  simulated: Dictionary["booking"]["simulated"];
};
type Problem = { kind: "lost" } | { kind: "invalid"; text: string };

export function CancelForm({ cancel, back, labels, changed, simulated }: CancelFormProps) {
  const setNews = useSetNews();
  const [problem, setProblem] = useState<Problem | null>(null);
  const [pending, startTransition] = useTransition();
  const sending = useRef(false);
  const reason = useRef<HTMLTextAreaElement>(null);
  const lost = useRef<HTMLDivElement>(null);
  const error = problem?.kind === "invalid" ? problem.text : undefined;

  // What the details said before this page
  useEffect(() => setNews(null), [setNews]);
  useEffect(() => {
    if (problem) (problem.kind === "lost" ? lost : reason).current?.focus();
  }, [problem]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    startTransition(async () => {
      try {
        const answer = await cancel(reason.current?.value ?? "");
        // In the other answers the page, already read again, goes to the details or to the 404
        if (answer.status === "invalid") {
          setProblem({ kind: "invalid", text: labels.errors[answer.error] });
        } else if (answer.status === "state_changed") {
          setNews({ text: changed });
        } else if (answer.status === "done") {
          const messages = answer.messages.map(({ channel, text }) => ({
            title: simulated[channel],
            text,
          }));
          setNews({ text: labels.done, about: "canceled_by_shop", messages });
        }
      } catch (failure) {
        // The login page or the 403, when the session ended: an answer, not a lost one
        unstable_rethrow(failure);
        setProblem({ kind: "lost" });
      } finally {
        sending.current = false;
      }
    });
  }

  return (
    // method="post" and a field without a name: without JavaScript the reason goes nowhere, not
    // even to the address
    <form method="post" onSubmit={submit}>
      <noscript>
        <p>{labels.noScript}</p>
      </noscript>
      <div ref={lost} tabIndex={-1}>
        <ErrorMessage>
          {problem?.kind === "lost" && !pending ? labels.unknown : undefined}
        </ErrorMessage>
      </div>
      <div className={fieldStyles.field}>
        <label htmlFor="reason">{labels.reason}</label>
        <p id="reason-hint" className={fieldStyles.hint}>
          {labels.reasonHint}
        </p>
        {/* No maxLength: the browser counts in another way and cuts a pasted text without saying.
            autoComplete="off": the browser does not keep the text to fill the field again */}
        <textarea
          ref={reason}
          id="reason"
          rows={5}
          autoComplete="off"
          readOnly={pending}
          aria-required="true"
          aria-invalid={error ? "true" : undefined}
          aria-describedby={error ? "reason-hint reason-error" : "reason-hint"}
        />
        {error ? (
          <p id="reason-error" className={fieldStyles.error}>
            <ErrorIcon />
            {error}
          </p>
        ) : null}
      </div>
      <div className={styles.actions}>
        <button type="submit" className="button" aria-disabled={pending}>
          {pending ? labels.pending : labels.submit}
        </button>
        <Link href={back} prefetch={false} className="button button-outline">
          {labels.back}
        </Link>
      </div>
      <p role="status" className="sr-only">
        {pending ? labels.pending : ""}
      </p>
    </form>
  );
}
