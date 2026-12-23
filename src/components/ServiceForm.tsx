"use client";

import { useActionState, useEffect, useRef, type MouseEvent } from "react";
import { Field } from "@/components/Field";
import type { Dictionary } from "@/i18n/pt";
import type { FormState, FormValues } from "@/app/(default)/equipe/servicos/form-state";

type ServiceFormProps = {
  // A Server Action, already bound to the id when it edits
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  initialValues: FormValues;
  labels: Dictionary["services"]["form"];
};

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
    { key: "name", label: labels.name, hint: "", inputMode: undefined },
    { key: "duration", label: labels.duration, hint: labels.durationHint, inputMode: "numeric" },
    { key: "price", label: labels.price, hint: labels.priceHint, inputMode: "decimal" },
  ] as const;

  return (
    // noValidate: the rules run on the server, and the error text comes from our dictionary
    <form ref={form} action={formAction} noValidate>
      {fields.map(({ key, label, hint, inputMode }) => {
        const code = errors[key];
        return (
          <Field
            key={key}
            id={key}
            name={key}
            label={label}
            hint={hint}
            error={code ? (labels.errors[key] as Record<string, string>)[code] : undefined}
            // type="text": number inputs accept "1e3" and format by the browser language
            type="text"
            inputMode={inputMode}
            autoComplete="off"
            defaultValue={values[key]}
            aria-required="true"
          />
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
