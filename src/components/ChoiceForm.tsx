"use client";

import Form from "next/form";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useBookingMemory } from "@/components/BookingMemory";
import { ErrorMessage } from "@/components/ErrorMessage";
import styles from "./Booking.module.scss";

type ChoiceFormProps = {
  path: string; // the page of the wizard: the one of the customer or the one of the staff
  previous: Record<string, string>; // choices of the steps before
  problem?: string;
  labels: { missing: string; submit: string };
  fixedSubmit?: boolean;
  children: ReactNode; // the radios, all "required"
};

// A GET form: the choice goes to the URL, also without JavaScript. With it, <Form> changes the
// step without loading another page, so BookingMemory survives.
export function ChoiceForm({
  path,
  previous,
  problem,
  labels,
  fixedSubmit,
  children,
}: ChoiceFormProps) {
  const { setNotice } = useBookingMemory();
  const [error, setError] = useState(problem);
  const [refusals, setRefusals] = useState(0);
  const message = useRef<HTMLDivElement>(null);

  // After the render, when the message is already on the page
  useEffect(() => {
    if (refusals) message.current?.focus();
  }, [refusals]);

  // "required" makes the browser refuse an empty choice. Our message replaces its bubble.
  // Capture, because this event does not bubble from the radio to the form
  function refuse(event: FormEvent) {
    event.preventDefault();
    setError(labels.missing);
    setRefusals((count) => count + 1);
  }

  return (
    <Form
      action={path}
      prefetch={false}
      onInvalidCapture={refuse}
      onChange={() => setError(undefined)}
      onSubmit={() => setNotice(null)}
    >
      {Object.entries(previous).map(([key, value]) => (
        <input key={key} type="hidden" name={key} value={value} />
      ))}
      <div ref={message} tabIndex={-1}>
        <ErrorMessage>{error}</ErrorMessage>
      </div>
      {children}
      <div className={fixedSubmit ? styles.fixedSubmit : undefined}>
        <button type="submit" className="button">
          {labels.submit}
        </button>
      </div>
    </Form>
  );
}
