"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { CodeAnswer } from "@/app/(default)/entrar/actions";
import { AskAgain, CodeField, SimulatedMessage } from "@/components/CodeParts";
import { ErrorMessage } from "@/components/ErrorMessage";
import { Field } from "@/components/Field";
import { useCountdown, useSend } from "@/components/use-send";
import type { Dictionary } from "@/i18n/pt";

export type Channel = "phone" | "email";

type EntryFormProps = {
  request: (channel: Channel, contact: string) => Promise<CodeAnswer>;
  verify: (channel: Channel, contact: string, code: string) => Promise<{ error: string }>;
  // What happened before arriving here
  notice?: string;
  simulated: Record<Channel, string>;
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
    | "unknown"
    | "noScript"
    | "byEmail"
    | "byPhone"
    | "emailText"
    | "email"
    | "emailHint"
    | "emailCodeText"
  >;
};

// Two steps on the same page. The contact and the code stay here: not in the address, not in the
// storage of the browser. Reloading goes back to the first step
export function EntryForm({ request, verify, notice, simulated, labels }: EntryFormProps) {
  const [channel, setChannel] = useState<Channel>("phone");
  const [contact, setContact] = useState("");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState(""); // empty: still on the first step
  const [contactError, setContactError] = useState("");
  const [left, setLeft] = useCountdown();
  const { send, pending, problem, setProblem, alert } = useSend(labels.unknown);
  const codeForm = useRef<HTMLFormElement>(null);
  const contactForm = useRef<HTMLFormElement>(null);
  const switched = useRef(false);

  useEffect(() => {
    if (contactError) contactForm.current?.querySelector("input")?.focus();
  }, [contactError]);
  useEffect(() => {
    if (message) codeForm.current?.querySelector("input")?.focus();
  }, [message]);
  // The link that had the focus gave place to the other one: it goes to the new field
  useEffect(() => {
    if (switched.current) contactForm.current?.querySelector("input")?.focus();
  }, [channel]);

  const byPhone = channel === "phone";

  function other() {
    switched.current = true;
    setChannel(byPhone ? "email" : "phone");
    setContact("");
    setContactError("");
    setProblem(null);
  }

  const askCode = () =>
    send(async () => {
      const answer = await request(channel, contact);
      setContactError(answer.status === "invalid" ? answer.error : "");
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
      const answer = await verify(channel, contact, code);
      if (answer?.error) setProblem({ text: answer.error });
    });

  const submit = (action: () => void) => (event: FormEvent) => {
    event.preventDefault();
    action();
  };

  return (
    <>
      <noscript>
        <p>{labels.noScript}</p>
      </noscript>
      {notice && !message ? <p>{notice}</p> : null}
      <h1>{message ? labels.codeTitle : labels.title}</h1>
      <p>
        {message
          ? byPhone
            ? labels.codeText
            : labels.emailCodeText
          : byPhone
            ? labels.text
            : labels.emailText}
      </p>
      {message ? <SimulatedMessage title={simulated[channel]} text={message} /> : null}
      <div ref={alert} tabIndex={-1}>
        <ErrorMessage>{problem}</ErrorMessage>
      </div>

      {/* method="post" and fields without a name: without JavaScript nothing goes into the address */}
      {message ? (
        <form ref={codeForm} method="post" onSubmit={submit(check)} noValidate>
          <CodeField
            id="code"
            label={labels.code}
            value={code}
            onChange={setCode}
            pending={pending}
          />
          <button type="submit" className="button" aria-disabled={pending}>
            {pending ? labels.entering : labels.enter}
          </button>
          <AskAgain left={left} label={labels.again} waiting={labels.againIn} onAsk={askCode} />
        </form>
      ) : (
        <>
          <form ref={contactForm} method="post" onSubmit={submit(askCode)} noValidate>
            <Field
              id={channel}
              label={byPhone ? labels.phone : labels.email}
              hint={byPhone ? labels.phoneHint : labels.emailHint}
              error={contactError || undefined}
              type={byPhone ? "tel" : "email"}
              autoComplete="off"
              readOnly={pending}
              aria-required="true"
              value={contact}
              onChange={(event) => setContact(event.target.value)}
            />
            <button type="submit" className="button" aria-disabled={pending}>
              {pending ? labels.sending : labels.send}
            </button>
          </form>
          <p>
            <button type="button" className="link-tap" onClick={other}>
              {byPhone ? labels.byEmail : labels.byPhone}
            </button>
          </p>
        </>
      )}
      <p role="status" className="sr-only">
        {pending ? (message ? labels.entering : labels.sending) : ""}
      </p>
    </>
  );
}
