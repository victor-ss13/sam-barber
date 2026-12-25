"use client";

import { useEffect, useRef, useState } from "react";
import type { Dictionary } from "@/i18n/pt";
import styles from "./Booking.module.scss";

type BookingConfirmationProps = {
  code: string;
  summary: string;
  cancelText: string | null;
  messages: { title: string; text: string }[];
  labels: Dictionary["booking"]["confirmation"];
};

export function BookingConfirmation({
  code,
  summary,
  cancelText,
  messages,
  labels,
}: BookingConfirmationProps) {
  const title = useRef<HTMLHeadingElement>(null);
  const [copy, setCopy] = useState<"" | "copied" | "failed">("");
  const path = `/agendamento/${code}`;
  // Only rendered after an answer, so there is always a window
  const link = window.location.origin + path;

  useEffect(() => {
    document.title = labels.metaTitle;
    title.current?.focus();
    // Reloading starts again, instead of saying that the time just booked is not available
    window.history.replaceState(null, "", "/agendar");
  }, [labels.metaTitle]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  return (
    <>
      <h1 ref={title} tabIndex={-1}>
        {labels.title}
      </h1>
      <p className={styles.summary}>{summary}</p>
      {cancelText ? <p>{cancelText}</p> : null}
      {messages.map((message) => (
        <section key={message.title} className={styles.message}>
          <h2>{message.title}</h2>
          <p>{message.text}</p>
          <p className={styles.link}>{link}</p>
        </section>
      ))}
      <p>{labels.keepLink}</p>
      <div className={styles.actions}>
        {/* Not <Link>: it would ask the server for this address before anyone opens it, and a new
            document is what makes the Referrer-Policy of that page count */}
        <a href={path} className="button">
          {labels.open}
        </a>
        <button type="button" className="button button-outline" onClick={copyLink}>
          {labels.copy}
        </button>
      </div>
      <p role="status">{copy ? labels[copy] : ""}</p>
    </>
  );
}
