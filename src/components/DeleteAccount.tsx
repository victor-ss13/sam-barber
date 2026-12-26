"use client";

import { useEffect, useRef } from "react";
import { ErrorMessage } from "@/components/ErrorMessage";
import { useSend } from "@/components/use-send";
import type { Dictionary } from "@/i18n/pt";
import styles from "./Booking.module.scss";

type DeleteAccountProps = {
  action: () => Promise<void>;
  labels: Dictionary["customer"]["account"]["remove"];
};

export function DeleteAccount({ action, labels }: DeleteAccountProps) {
  const { send, pending, problem, setProblem, alert } = useSend(labels.unknown);
  const dialog = useRef<HTMLDialogElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  // Leaving the page with the dialog open would keep the page behind it unable to scroll
  useEffect(() => {
    const element = dialog.current;
    return () => element?.close();
  }, []);

  function open() {
    setProblem(null);
    dialog.current?.showModal();
    // The browser would choose the first button, which deletes
    keep.current?.focus();
  }

  return (
    <div className={styles.remove}>
      <button type="button" className={`link-tap ${styles.danger}`} onClick={open}>
        {labels.open}
      </button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby="delete-title"
        aria-describedby="delete-text"
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
      >
        <h2 id="delete-title">{labels.title}</h2>
        <p id="delete-text">{labels.text}</p>
        <div ref={alert} tabIndex={-1}>
          <ErrorMessage>{problem}</ErrorMessage>
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className="button"
            aria-disabled={pending}
            onClick={() => send(action)}
          >
            {pending ? labels.pending : labels.confirm}
          </button>
          <button
            ref={keep}
            type="button"
            className="button button-outline"
            aria-disabled={pending}
            onClick={() => {
              if (!pending) dialog.current?.close();
            }}
          >
            {labels.keep}
          </button>
        </div>
        <p role="status" className="sr-only">
          {pending ? labels.pending : ""}
        </p>
      </dialog>
    </div>
  );
}
