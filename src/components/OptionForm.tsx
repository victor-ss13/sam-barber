"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { CheckIcon } from "@/components/CheckIcon";
import { ErrorMessage } from "@/components/ErrorMessage";
import styles from "./Booking.module.scss";

type OptionFormProps = {
  name: string;
  options: { value: string; content: ReactNode }[];
  previous?: Record<string, string>; // choices of the steps before
  problem?: string;
  labels: { legend: string; missing: string; submit: string };
};

// A plain GET form: the browser itself writes the choice in the URL, also without JavaScript
export function OptionForm({ name, options, previous = {}, problem, labels }: OptionFormProps) {
  const [error, setError] = useState(problem);
  const [refusals, setRefusals] = useState(0);
  const message = useRef<HTMLDivElement>(null);

  // After the render, when the message is already on the page
  useEffect(() => {
    if (refusals) message.current?.focus();
  }, [refusals]);

  // "required" makes the browser refuse an empty choice. Our message replaces its bubble
  function refuse(event: FormEvent) {
    event.preventDefault();
    setError(labels.missing);
    setRefusals((count) => count + 1);
  }

  return (
    <form action="/agendar">
      {Object.entries(previous).map(([key, value]) => (
        <input key={key} type="hidden" name={key} value={value} />
      ))}
      <div ref={message} tabIndex={-1}>
        <ErrorMessage>{error}</ErrorMessage>
      </div>
      <fieldset className={styles.options}>
        <legend className="sr-only">{labels.legend}</legend>
        {options.map(({ value, content }) => (
          <label key={value} className={styles.option}>
            <input
              type="radio"
              name={name}
              value={value}
              required
              onInvalid={refuse}
              onChange={() => setError(undefined)}
            />
            <span className={styles.marker}>
              <CheckIcon />
            </span>
            {content}
          </label>
        ))}
      </fieldset>
      <button type="submit" className="button">
        {labels.submit}
      </button>
    </form>
  );
}
