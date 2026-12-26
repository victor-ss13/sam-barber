"use client";

// The data of the person in the area of the account: creating it, and editing the name
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { FieldErrors } from "@/app/(default)/field-errors";
import { ErrorMessage } from "@/components/ErrorMessage";
import { Field } from "@/components/Field";
import { useSend } from "@/components/use-send";
import { Value } from "@/components/Value";
import type { Dictionary } from "@/i18n/pt";
import styles from "./Booking.module.scss";

type Fields = { firstName: string; lastName: string; email?: string };

type PersonFormProps<T extends Fields> = {
  action: (input: T) => Promise<{ errors: FieldErrors }>;
  initial: T;
  phone?: { label: string; value: string };
  labels: {
    fields: Dictionary["booking"]["customer"]["fields"];
    exampleNotice: string;
    submit: string;
    pending: string;
    unknown: string;
    noScript: string;
  };
};

const names = ["firstName", "lastName", "email"] as const;

export function PersonForm<T extends Fields>({
  action,
  initial,
  phone,
  labels,
}: PersonFormProps<T>) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const { send, pending, problem, alert } = useSend(labels.unknown);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  function submit(event: FormEvent) {
    event.preventDefault();
    send(async () => {
      const answer = await action(values);
      // Without an answer the page is already changing
      if (answer) setErrors(answer.errors);
    });
  }

  return (
    <form ref={form} method="post" onSubmit={submit} noValidate autoComplete="off">
      <noscript>
        <p>{labels.noScript}</p>
      </noscript>
      <div ref={alert} tabIndex={-1}>
        <ErrorMessage>{problem}</ErrorMessage>
      </div>
      <p className={styles.example}>{labels.exampleNotice}</p>
      {names.map((name) =>
        initial[name] === undefined ? null : (
          <Field
            key={name}
            id={name}
            type={name === "email" ? "email" : "text"}
            label={labels.fields[name]}
            error={errors[name]}
            value={values[name]}
            onChange={(event) => setValues({ ...values, [name]: event.target.value })}
            readOnly={pending}
            autoComplete="off"
            aria-required={name === "email" ? undefined : true}
          />
        ),
      )}
      {phone ? <Value {...phone} /> : null}
      <button type="submit" className={`button ${styles.confirm}`} aria-disabled={pending}>
        {pending ? labels.pending : labels.submit}
      </button>
      <p role="status" className="sr-only">
        {pending ? labels.pending : ""}
      </p>
    </form>
  );
}
