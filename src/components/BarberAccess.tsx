"use client";

import { useActionState, useEffect, useRef, useState, type MouseEvent } from "react";
import type { AccessState } from "@/app/(default)/equipe/barbeiros/form-state";
import { Field } from "@/components/Field";
import type { Dictionary } from "@/i18n/pt";
import styles from "./BarberAccess.module.scss";

type BarberAccessProps = {
  access: "none" | "active" | "provisional" | "demo";
  active: boolean;
  email: string;
  // Server Actions already bound to the id
  create: (formData: FormData) => Promise<AccessState>;
  changeEmail: (formData: FormData) => Promise<AccessState>;
  newPassword: () => Promise<AccessState>;
  labels: Dictionary["barbers"]["accessSection"];
};

type Request = { run: () => Promise<AccessState> };

export function BarberAccess(props: BarberAccessProps) {
  const { access, active, email, labels } = props;
  // The previous state stays here: passed to a Server Action, it would send the password back
  const [state, send, pending] = useActionState(
    (_previous: AccessState, request: Request) => request.run(),
    {},
  );
  const section = useRef<HTMLElement>(null);
  const hasAccess = access !== "none";

  useEffect(() => {
    section.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);

  const guard = (event: MouseEvent) => pending && event.preventDefault();

  // R106: nothing to manage in the access of the demo
  if (access === "demo") {
    return (
      <section className={styles.access} aria-labelledby="access-title">
        <h2 id="access-title">{labels.title}</h2>
        <p>{labels.demo}</p>
      </section>
    );
  }

  return (
    <section ref={section} className={styles.access} aria-labelledby="access-title">
      <h2 id="access-title">{labels.title}</h2>
      <p>{labels[access]}</p>
      {active ? null : <p className={styles.note}>{labels.inactive}</p>}

      {/* Always here, so that the change of its text is announced. Emptied while waiting, so
          that a second password is announced too. Never the password itself */}
      <p role="status" className="sr-only">
        {state.password && !pending ? labels.passwordReady : ""}
      </p>
      {state.password ? (
        // A new password is a new component: "copied" does not stay from the one before
        <Password key={state.password} password={state.password} labels={labels} />
      ) : null}
      <p role="status">{state.done === "email" ? labels.emailSaved : ""}</p>
      {state.error === "stale" ? <p role="alert">{labels.errors.stale}</p> : null}

      <form
        action={(data) =>
          send({ run: () => (hasAccess ? props.changeEmail(data) : props.create(data)) })
        }
        noValidate
      >
        <Field
          id="email"
          name="email"
          label={labels.email}
          error={state.error && state.error !== "stale" ? labels.errors[state.error] : undefined}
          type="email"
          autoComplete="off"
          defaultValue={state.email ?? email}
          aria-required="true"
        />
        <button
          type="submit"
          className="button button-outline"
          aria-disabled={pending}
          onClick={guard}
        >
          {pending ? labels.pending : hasAccess ? labels.changeEmail : labels.create}
        </button>
      </form>

      {hasAccess ? (
        <form action={() => send({ run: () => props.newPassword() })} className={styles.second}>
          <p className={styles.note}>{labels.endsSessions}</p>
          <button
            type="submit"
            className="button button-outline"
            aria-disabled={pending}
            onClick={guard}
          >
            {labels.newPassword}
          </button>
        </form>
      ) : null}
    </section>
  );
}

// Shown from the memory of this screen only: no URL, storage or cookie
function Password({
  password,
  labels,
}: {
  password: string;
  labels: Dictionary["barbers"]["accessSection"];
}) {
  const [copy, setCopy] = useState("");
  const [gone, setGone] = useState(false);

  // The browser may keep the whole page to show it on "back": forget before leaving
  useEffect(() => {
    const forget = () => setGone(true);
    window.addEventListener("pagehide", forget);
    return () => window.removeEventListener("pagehide", forget);
  }, []);

  if (gone) return null;

  return (
    <div className={styles.password}>
      <h3>{labels.passwordTitle}</h3>
      <code data-testid="provisional-password">{password}</code>
      <p>{labels.passwordWarning}</p>
      <button
        type="button"
        className="button button-outline"
        onClick={() =>
          navigator.clipboard.writeText(password).then(
            () => setCopy(labels.copied),
            () => setCopy(labels.copyFailed),
          )
        }
      >
        {labels.copy}
      </button>
      <p role="status">{copy}</p>
    </div>
  );
}
