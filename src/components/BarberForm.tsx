"use client";

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react";
import {
  fieldName,
  type BarberFormState,
  type BarberValues,
} from "@/app/(default)/equipe/barbeiros/form-state";
import { ErrorMessage } from "@/components/ErrorMessage";
import { Field } from "@/components/Field";
import type { Dictionary } from "@/i18n/pt";
import styles from "./BarberForm.module.scss";

type BarberFormProps = {
  action: (previous: BarberFormState, formData: FormData) => Promise<BarberFormState>;
  initialValues: BarberValues;
  labels: Dictionary["barbers"]["form"];
};

// Monday first on the screen; 0 is Sunday in the database
const screenOrder = [1, 2, 3, 4, 5, 6, 0];

export function BarberForm({ action, initialValues, labels }: BarberFormProps) {
  const [state, formAction, pending] = useActionState(action, {
    values: initialValues,
    errors: {},
  });
  // Half-typed times, which only the browser can see
  const [halfTyped, setHalfTyped] = useState<string[]>([]);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state, halfTyped]);

  // A time with only the hour typed is sent as "", the same as a day off. It must not be:
  // the person meant to write something
  function check(event: FormEvent<HTMLFormElement>) {
    const bad = [...event.currentTarget.querySelectorAll<HTMLInputElement>('input[type="time"]')]
      .filter((input) => input.validity.badInput)
      .map((input) => input.name);
    setHalfTyped(bad);
    if (bad.length) event.preventDefault();
  }

  const { values, errors } = state;
  const hourErrors = new Map<string, string>();
  let formError = "";
  for (const { weekday, period, field, code } of errors.hours ?? []) {
    if (weekday === null || period === null || code === "malformed" || code === "too_many") {
      formError = labels.malformed;
    } else {
      hourErrors.set(fieldName(weekday, period, field ?? "start"), labels.errors.hours[code]);
    }
  }
  for (const name of halfTyped) hourErrors.set(name, labels.errors.hours.invalid_time);

  return (
    <form ref={form} action={formAction} onSubmit={check} noValidate>
      <ErrorMessage>{formError}</ErrorMessage>
      <Field
        id="name"
        name="name"
        label={labels.name}
        error={errors.name ? labels.errors.name[errors.name] : undefined}
        type="text"
        autoComplete="off"
        defaultValue={values.name}
        aria-required="true"
      />

      <h2 className={styles.title}>{labels.hoursTitle}</h2>
      <p>{labels.hoursHint}</p>
      {screenOrder.map((weekday) => (
        <fieldset key={weekday} className={styles.day}>
          <legend>{labels.weekdays[weekday]}</legend>
          {[0, 1].map((period) => {
            const periodLabel = period === 0 ? labels.firstPeriod : labels.secondPeriod;
            return (
              <div key={period} role="group" aria-label={periodLabel}>
                <p className={styles.period}>{periodLabel}</p>
                <div className={styles.times}>
                  {(["start", "end"] as const).map((end) => {
                    const name = fieldName(weekday, period, end);
                    return (
                      <Field
                        key={name}
                        id={name}
                        name={name}
                        label={labels[end]}
                        error={hourErrors.get(name)}
                        type="time"
                        step={900}
                        defaultValue={values.hours[name] ?? ""}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </fieldset>
      ))}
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
