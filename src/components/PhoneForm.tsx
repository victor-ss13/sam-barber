"use client";

// R48: the new number and where to prove it is the owner of the account, then both codes
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { PhoneCodeAnswer } from "@/app/(default)/minha-conta/actions";
import { CheckIcon } from "@/components/CheckIcon";
import { AskAgain, CodeField, SimulatedMessage } from "@/components/CodeParts";
import { ErrorMessage } from "@/components/ErrorMessage";
import { Field } from "@/components/Field";
import { useCountdown, useSend } from "@/components/use-send";
import type { Dictionary } from "@/i18n/pt";
import type { Proof } from "@/server/customer/contacts";
import styles from "./Booking.module.scss";

type Account = Dictionary["customer"]["account"];

type PhoneFormProps = {
  request: (phone: string, proof: Proof) => Promise<PhoneCodeAnswer>;
  change: (input: {
    phone: string;
    proof: Proof;
    newCode: string;
    proofCode: string;
  }) => Promise<{ error: string }>;
  byEmail: boolean; // there is a confirmed e-mail to choose
  labels: Pick<
    Account,
    | "changePhone"
    | "newPhone"
    | "where"
    | "whereOptions"
    | "sendCodes"
    | "codesTitle"
    | "newCode"
    | "proofCodes"
    | "simulatedNew"
    | "simulatedProof"
    | "againBoth"
    | "againBothIn"
    | "confirm"
    | "confirming"
    | "noScript"
  > & { hint: string; sending: string; unknown: string };
};

export function PhoneForm({ request, change, byEmail, labels }: PhoneFormProps) {
  const [phone, setPhone] = useState("");
  const [proof, setProof] = useState<Proof>("phone");
  const [codes, setCodes] = useState({ newCode: "", proofCode: "" });
  const [messages, setMessages] = useState<{ newMessage: string; proofMessage: string }>();
  const [phoneError, setPhoneError] = useState("");
  const [left, setLeft] = useCountdown();
  const { send, pending, problem, setProblem, alert } = useSend(labels.unknown);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (phoneError || messages) form.current?.querySelector("input")?.focus();
  }, [phoneError, messages]);

  const ask = () =>
    send(async () => {
      const answer = await request(phone, proof);
      setPhoneError(answer.status === "invalid" ? answer.error : "");
      if (answer.status === "sent") {
        setMessages(answer);
        setCodes({ newCode: "", proofCode: "" });
        setLeft(answer.seconds);
      } else if (answer.status !== "invalid") {
        setProblem({ text: answer.error });
        if (answer.status === "wait") setLeft(answer.seconds);
      }
    });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!messages) return ask();
    send(async () => {
      const answer = await change({ phone, proof, ...codes });
      if (answer?.error) setProblem({ text: answer.error });
    });
  }

  const button = messages
    ? pending
      ? labels.confirming
      : labels.confirm
    : pending
      ? labels.sending
      : labels.sendCodes;

  return (
    <>
      <noscript>
        <p>{labels.noScript}</p>
      </noscript>
      <h1>{messages ? labels.codesTitle : labels.changePhone}</h1>
      <div ref={alert} tabIndex={-1}>
        <ErrorMessage>{problem}</ErrorMessage>
      </div>
      <form ref={form} method="post" onSubmit={submit} noValidate>
        {messages ? (
          <div key="codes">
            <SimulatedMessage title={labels.simulatedNew} text={messages.newMessage} />
            <CodeField
              id="new-code"
              label={labels.newCode}
              value={codes.newCode}
              onChange={(newCode) => setCodes({ ...codes, newCode })}
              pending={pending}
            />
            <SimulatedMessage title={labels.simulatedProof[proof]} text={messages.proofMessage} />
            <CodeField
              id="proof-code"
              label={labels.proofCodes[proof]}
              value={codes.proofCode}
              onChange={(proofCode) => setCodes({ ...codes, proofCode })}
              pending={pending}
            />
          </div>
        ) : (
          <div key="phone">
            <Field
              id="new-phone"
              label={labels.newPhone}
              hint={labels.hint}
              error={phoneError || undefined}
              type="tel"
              autoComplete="off"
              readOnly={pending}
              aria-required="true"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
            {byEmail ? (
              <fieldset className={styles.options}>
                <legend>{labels.where}</legend>
                {(["phone", "email"] as const).map((value) => (
                  <label key={value} className={styles.option}>
                    <input
                      type="radio"
                      name="proof"
                      value={value}
                      checked={proof === value}
                      onChange={() => setProof(value)}
                    />
                    <span className={styles.marker}>
                      <CheckIcon />
                    </span>
                    {labels.whereOptions[value]}
                  </label>
                ))}
              </fieldset>
            ) : null}
          </div>
        )}
        <button type="submit" className="button" aria-disabled={pending}>
          {button}
        </button>
        {messages ? (
          <AskAgain left={left} label={labels.againBoth} waiting={labels.againBothIn} onAsk={ask} />
        ) : null}
      </form>
      <p role="status" className="sr-only">
        {pending ? (messages ? labels.confirming : labels.sending) : ""}
      </p>
    </>
  );
}
