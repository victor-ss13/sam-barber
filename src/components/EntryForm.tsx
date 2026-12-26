"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import type { CodeAnswer, verifyCodeAction } from "@/app/(default)/entrar/actions";
import { ErrorMessage } from "@/components/ErrorMessage";
import { Field } from "@/components/Field";
import type { Dictionary } from "@/i18n/pt";
import styles from "./Booking.module.scss";

type EntryFormProps = {
  request: (phone: string) => Promise<CodeAnswer>;
  verify: (phone: string, code: string) => ReturnType<typeof verifyCodeAction>;
  ended: boolean;
  simulated: string;
  // Only the texts that this form shows
  labels: Pick<
    Dictionary["customer"]["entry"],
    | "title"
    | "text"
    | "phone"
    | "phoneHint"
    | "send"
    | "sending"
    | "codeTitle"
    | "codeText"
    | "code"
    | "enter"
    | "entering"
    | "again"
    | "againIn"
    | "ended"
    | "unknown"
    | "noScript"
  >;
};

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

// Two steps on the same page. The phone and the code stay here: not in the address, not in the
// storage of the browser. Reloading goes back to the first step
export function EntryForm({ request, verify, ended, simulated, labels }: EntryFormProps) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState(""); // empty: still on the first step
  const [left, setLeft] = useState(0); // seconds until another code may be asked
  const [phoneError, setPhoneError] = useState("");
  const [problem, setProblem] = useState<{ text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const sending = useRef(false);
  const alert = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const codeField = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (problem) alert.current?.focus();
  }, [problem]);
  useEffect(() => {
    if (phoneError) document.getElementById("phone")?.focus();
  }, [phoneError]);
  useEffect(() => {
    if (message) codeField.current?.querySelector("input")?.focus();
  }, [message]);
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);

  function send(task: () => Promise<void>) {
    // A second click arrives before "pending" is on the screen
    if (sending.current) return;
    sending.current = true;
    setProblem(null);
    startTransition(async () => {
      try {
        await task();
      } catch (failure) {
        // The redirect after entering is an answer, not a lost one
        unstable_rethrow(failure);
        setProblem({ text: labels.unknown });
      } finally {
        sending.current = false;
      }
    });
  }

  const askCode = () =>
    send(async () => {
      const answer = await request(phone);
      setPhoneError(answer.status === "invalid" ? answer.error : "");
      if (answer.status === "sent") {
        setMessage(answer.message);
        setCode("");
        setLeft(answer.seconds);
      } else if (answer.status !== "invalid") {
        setProblem({ text: answer.error });
        if (answer.status === "wait") setLeft(answer.seconds);
      }
    });

  const check = () =>
    send(async () => {
      const answer = await verify(phone, code);
      if (answer?.error) setProblem({ text: answer.error });
    });

  return (
    <>
      <noscript>
        <p>{labels.noScript}</p>
      </noscript>
      {ended && !message ? <p>{labels.ended}</p> : null}
      <h1 ref={title}>{message ? labels.codeTitle : labels.title}</h1>
      <p>{message ? labels.codeText : labels.text}</p>
      {message ? (
        <section className={styles.message} aria-labelledby="simulated">
          <h2 id="simulated">{simulated}</h2>
          <p>{message}</p>
        </section>
      ) : null}
      <div ref={alert} tabIndex={-1}>
        <ErrorMessage>{pending ? undefined : problem?.text}</ErrorMessage>
      </div>

      {/* method="post" and fields without a name: without JavaScript nothing goes into the address */}
      {message ? (
        <form
          method="post"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            check();
          }}
          noValidate
        >
          <div ref={codeField}>
            {/* No maxLength: it would cut a code pasted with a space */}
            <Field
              id="code"
              label={labels.code}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              readOnly={pending}
              aria-required="true"
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </div>
          <button type="submit" className="button" aria-disabled={pending}>
            {pending ? labels.entering : labels.enter}
          </button>
          {left > 0 ? (
            // The count is not read by a screen reader at every second
            <p>
              {labels.againIn} {clock(left)}
            </p>
          ) : (
            <p>
              <button type="button" className="link-tap" onClick={askCode}>
                {labels.again}
              </button>
            </p>
          )}
        </form>
      ) : (
        <form
          method="post"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            askCode();
          }}
          noValidate
        >
          <Field
            id="phone"
            label={labels.phone}
            hint={labels.phoneHint}
            error={phoneError || undefined}
            type="tel"
            autoComplete="off"
            readOnly={pending}
            aria-required="true"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
          <button type="submit" className="button" aria-disabled={pending}>
            {pending ? labels.sending : labels.send}
          </button>
        </form>
      )}
      <p role="status" className="sr-only">
        {pending ? (message ? labels.entering : labels.sending) : ""}
      </p>
    </>
  );
}
