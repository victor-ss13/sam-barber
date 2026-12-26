"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import type {
  Checked,
  Field as Name,
  TimeOffAnswer,
} from "@/app/(default)/equipe/barbeiros/[id]/folgas/actions";
import { AppointmentLines } from "@/components/AppointmentLines";
import { ErrorMessage } from "@/components/ErrorMessage";
import { Field } from "@/components/Field";
import type { Dictionary } from "@/i18n/pt";
import shiftStyles from "./BarberForm.module.scss";
import styles from "./TimeOff.module.scss";

type Values = Record<Name, string>;

type TimeOffFormProps = {
  preview: (values: Values) => Promise<TimeOffAnswer>;
  create: (values: Values, seen: string[]) => Promise<TimeOffAnswer>;
  hint: string;
  limits: { min: string; max: string };
  // Only texts: a function cannot go from the server to here
  labels: Pick<
    Dictionary["timeOff"]["form"],
    | "kind"
    | "days"
    | "part"
    | "firstDay"
    | "lastDay"
    | "day"
    | "start"
    | "end"
    | "next"
    | "checking"
    | "checkTitle"
    | "edit"
    | "saving"
    | "changed"
    | "overlaps"
    | "unavailable"
  > &
    Pick<Dictionary["timeOff"], "unknown" | "noScript">;
};

const empty = { firstDay: "", lastDay: "", day: "", start: "", end: "" };

export function TimeOffForm({ preview, create, hint, limits, labels }: TimeOffFormProps) {
  // Kept here, so that "back" brings what was typed
  const [values, setValues] = useState<Values>({ kind: "days", ...empty });
  const [checked, setChecked] = useState<Checked | null>(null);
  const [errors, setErrors] = useState<Partial<Record<Name, string>>>({});
  const [problem, setProblem] = useState<{ text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const sending = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (problem) alert.current?.focus();
  }, [problem]);
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);
  useEffect(() => {
    if (checked) title.current?.focus();
  }, [checked]);

  function send(ask: () => Promise<TimeOffAnswer>) {
    // A second click arrives before "pending" is on the screen
    if (sending.current) return;
    sending.current = true;
    setProblem(null);
    startTransition(async () => {
      try {
        const answer = await ask();
        setErrors(answer.status === "invalid" ? answer.errors : {});
        if ("period" in answer) {
          setChecked(answer);
          if (answer.status === "changed") setProblem({ text: labels.changed });
        } else {
          setChecked(null);
          if (answer.status === "overlaps") setProblem({ text: labels.overlaps });
          if (answer.status === "barber_unavailable") setProblem({ text: labels.unavailable });
        }
      } catch (failure) {
        // The redirect after saving, the login page or the 403: answers, not lost ones
        unstable_rethrow(failure);
        setProblem({ text: labels.unknown });
      } finally {
        sending.current = false;
      }
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    send(() => preview(values));
  }

  const field = (name: keyof typeof empty, type: "date" | "time") => (
    <Field
      id={name}
      label={labels[name]}
      error={errors[name]}
      type={type}
      {...(type === "date" ? limits : { step: 900 })}
      autoComplete="off"
      readOnly={pending}
      aria-required="true"
      value={values[name]}
      onChange={(event) => setValues({ ...values, [name]: event.target.value })}
    />
  );

  const count = checked?.appointments.length ?? 0;

  return (
    <>
      <noscript>
        <p>{labels.noScript}</p>
      </noscript>
      <div ref={alert} tabIndex={-1}>
        <ErrorMessage>{pending ? undefined : problem?.text}</ErrorMessage>
      </div>

      {/* method="post" and fields without a name: without JavaScript nothing goes anywhere */}
      <form ref={form} method="post" onSubmit={submit} noValidate hidden={!!checked}>
        <fieldset className={shiftStyles.days}>
          <legend>{labels.kind}</legend>
          {(["days", "part"] as const).map((kind) => (
            <label key={kind} className={shiftStyles.check}>
              <input
                type="radio"
                name="kind"
                checked={values.kind === kind}
                onChange={() => {
                  setValues({ ...values, kind });
                  setErrors({});
                }}
              />
              {labels[kind]}
            </label>
          ))}
        </fieldset>
        <ErrorMessage>{errors.kind}</ErrorMessage>
        <p>{hint}</p>
        {values.kind === "days" ? (
          <div className={shiftStyles.times}>
            {field("firstDay", "date")}
            {field("lastDay", "date")}
          </div>
        ) : (
          <>
            {field("day", "date")}
            <div className={shiftStyles.times}>
              {field("start", "time")}
              {field("end", "time")}
            </div>
          </>
        )}
        <button type="submit" className="button" aria-disabled={pending}>
          {pending ? labels.checking : labels.next}
        </button>
      </form>

      {checked ? (
        <section aria-labelledby="check-title">
          <h2 id="check-title" ref={title} tabIndex={-1}>
            {labels.checkTitle}
          </h2>
          <p>{checked.period}</p>
          <p>{checked.summary}</p>
          {count ? <AppointmentLines items={checked.appointments} /> : null}
          <div className={styles.actions}>
            <button
              type="button"
              className="button"
              aria-disabled={pending}
              onClick={() =>
                send(() =>
                  create(
                    values,
                    checked.appointments.map(({ id }) => id),
                  ),
                )
              }
            >
              {pending ? labels.saving : checked.submit}
            </button>
            <button
              type="button"
              className="button button-outline"
              aria-disabled={pending}
              onClick={() => {
                if (pending) return;
                setProblem(null);
                setChecked(null);
              }}
            >
              {labels.edit}
            </button>
          </div>
        </section>
      ) : null}
      <p role="status" className="sr-only">
        {pending ? (checked ? labels.saving : labels.checking) : ""}
      </p>
    </>
  );
}
