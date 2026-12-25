"use client";

import { useActionState } from "react";
import { ErrorMessage } from "@/components/ErrorMessage";
import type { ActiveState } from "@/app/(default)/equipe/barbeiros/form-state";
import styles from "@/styles/register.module.scss";

type ActiveToggleProps = {
  action: () => Promise<ActiveState>;
  note: string;
  submit: string;
  errors: Record<NonNullable<ActiveState["error"]>, string>;
};

// useActionState also works before the JavaScript loads: the answer comes in the new page
export function ActiveToggle({ action, note, submit, errors }: ActiveToggleProps) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form className={styles.toggle} action={formAction}>
      <p>{note}</p>
      <ErrorMessage>{state.error ? errors[state.error] : undefined}</ErrorMessage>
      <button type="submit" className="button button-outline">
        {submit}
      </button>
    </form>
  );
}
