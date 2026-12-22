"use client";

import { useActionState, useEffect, useRef, type MouseEvent } from "react";
import type { Dictionary } from "@/i18n/pt";
import type { FormState, FormValues } from "@/app/(default)/equipe/servicos/form-state";
import styles from "./ServiceForm.module.scss";

type ServiceFormProps = {
  // A Server Action, already bound to the id when it edits
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  initialValues: FormValues;
  labels: Dictionary["services"]["form"];
};

function ErrorIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth="2" />
      <path d="M10 5.5v5.5M10 13.5v1" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export function ServiceForm({ action, initialValues, labels }: ServiceFormProps) {
  const [state, formAction, pending] = useActionState(action, {
    values: initialValues,
    errors: {},
  });
  const form = useRef<HTMLFormElement>(null);

  // After a refused save, focus goes to the first field with an error
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);

  const { values, errors } = state;
  const fields = [
    { key: "name", label: labels.name, hint: "", inputMode: undefined, autoComplete: "off" },
    {
      key: "duration",
      label: labels.duration,
      hint: labels.durationHint,
      inputMode: "numeric",
      autoComplete: "off",
    },
    {
      key: "price",
      label: labels.price,
      hint: labels.priceHint,
      inputMode: "decimal",
      autoComplete: "off",
    },
  ] as const;

  return (
    // noValidate: the rules run on the server, and the error text comes from our dictionary
    <form ref={form} action={formAction} noValidate>
      {fields.map(({ key, label, hint, inputMode, autoComplete }) => {
        const code = errors[key];
        const message = code ? (labels.errors[key] as Record<string, string>)[code] : undefined;
        const hintId = `${key}-hint`;
        const errorId = `${key}-error`;
        return (
          <div className={styles.field} key={key}>
            <label htmlFor={key}>{label}</label>
            {hint ? (
              <p id={hintId} className={styles.hint}>
                {hint}
              </p>
            ) : null}
            <input
              id={key}
              name={key}
              // type="text": number inputs accept "1e3" and format by the browser language
              type="text"
              inputMode={inputMode}
              autoComplete={autoComplete}
              defaultValue={values[key]}
              aria-required="true"
              aria-invalid={message ? "true" : undefined}
              aria-describedby={
                [hint ? hintId : "", message ? errorId : ""].filter(Boolean).join(" ") || undefined
              }
            />
            {message ? (
              <p id={errorId} className={styles.error}>
                <ErrorIcon />
                {message}
              </p>
            ) : null}
          </div>
        );
      })}
      <button
        type="submit"
        className="button"
        aria-disabled={pending}
        onClick={(event: MouseEvent) => pending && event.preventDefault()}
      >
        {pending ? labels.pending : labels.submit}
      </button>
    </form>
  );
}
