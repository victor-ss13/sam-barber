"use client";

// R102: the address, then the code sent to it. Nothing of the account changes before the code
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { EmailCodeAnswer } from "@/app/(default)/minha-conta/actions";
import { AskAgain, CodeField, SimulatedMessage } from "@/components/CodeParts";
import { ErrorMessage } from "@/components/ErrorMessage";
import { Field } from "@/components/Field";
import { useCountdown, useSend } from "@/components/use-send";
import type { Dictionary } from "@/i18n/pt";

type EmailFormProps = {
  request: (email: string) => Promise<EmailCodeAnswer>;
  confirm: (email: string, code: string) => Promise<{ error: string }>;
  title: string;
  initial: string;
  simulated: string;
  labels: Pick<
    Dictionary["customer"]["entry"],
    | "email"
    | "emailHint"
    | "sending"
    | "codeTitle"
    | "emailCodeText"
    | "code"
    | "again"
    | "againIn"
    | "unknown"
  > & { send: string; confirm: string; confirming: string; noScript: string };
};

export function EmailForm(props: EmailFormProps) {
  const { request, confirm, title, initial, simulated, labels } = props;
  const [email, setEmail] = useState(initial);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [emailError, setEmailError] = useState("");
  const [left, setLeft] = useCountdown();
  const { send, pending, problem, setProblem, alert } = useSend(labels.unknown);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (emailError || message) form.current?.querySelector("input")?.focus();
  }, [emailError, message]);

  const ask = () =>
    send(async () => {
      const answer = await request(email);
      setEmailError(answer.status === "invalid" ? answer.error : "");
      if (answer.status === "sent") {
        setMessage(answer.message);
        setCode("");
        setLeft(answer.seconds);
      } else if (answer.status !== "invalid") {
        setProblem({ text: answer.error });
        if (answer.status === "wait") setLeft(answer.seconds);
      }
    });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!message) return ask();
    send(async () => {
      const answer = await confirm(email, code);
      if (answer?.error) setProblem({ text: answer.error });
    });
  }

  return (
    <>
      <noscript>
        <p>{labels.noScript}</p>
      </noscript>
      <h1>{message ? labels.codeTitle : title}</h1>
      {message ? (
        <>
          <p>{labels.emailCodeText}</p>
          <SimulatedMessage title={simulated} text={message} />
        </>
      ) : null}
      <div ref={alert} tabIndex={-1}>
        <ErrorMessage>{problem}</ErrorMessage>
      </div>
      <form ref={form} method="post" onSubmit={submit} noValidate>
        {message ? (
          <CodeField
            key="code"
            id="code"
            label={labels.code}
            value={code}
            onChange={setCode}
            pending={pending}
          />
        ) : (
          <Field
            key="email"
            id="email"
            label={labels.email}
            hint={labels.emailHint}
            error={emailError || undefined}
            type="email"
            autoComplete="off"
            readOnly={pending}
            aria-required="true"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        )}
        <button type="submit" className="button" aria-disabled={pending}>
          {message
            ? pending
              ? labels.confirming
              : labels.confirm
            : pending
              ? labels.sending
              : labels.send}
        </button>
        {message ? (
          <AskAgain left={left} label={labels.again} waiting={labels.againIn} onAsk={ask} />
        ) : null}
      </form>
      <p role="status" className="sr-only">
        {pending ? (message ? labels.confirming : labels.sending) : ""}
      </p>
    </>
  );
}
