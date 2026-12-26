"use client";

import { useEffect, useRef } from "react";
import type { Dictionary } from "@/i18n/pt";
import styles from "./Booking.module.scss";

type StaffConfirmationProps = {
  summary: string;
  messages: { title: string; text: string }[];
  agendaHref: string;
  labels: Dictionary["agenda"]["booking"]["confirmation"];
};

// R83: no link and no code, only the message that the customer would get (R32)
export function StaffConfirmation({
  summary,
  messages,
  agendaHref,
  labels,
}: StaffConfirmationProps) {
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = labels.metaTitle;
    title.current?.focus();
    // Reloading starts again, and does not bring back the form that was just sent
    window.history.replaceState(null, "", "/equipe/agenda/novo");
  }, [labels.metaTitle]);

  return (
    <>
      <h1 ref={title} tabIndex={-1} className="page-title">
        {labels.title}
      </h1>
      <p className={styles.summary}>{summary}</p>
      {messages.map((message) => (
        <section key={message.title} className={styles.message}>
          <h2>{message.title}</h2>
          <p>{message.text}</p>
        </section>
      ))}
      <p>{labels.linkNote}</p>
      {/* Plain <a>: a new document. The agenda is read again, and nothing that was typed for this
          customer is left in the memory of the page */}
      <div className={styles.actions}>
        <a href={agendaHref} className="button">
          {labels.openAgenda}
        </a>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/equipe/agenda/novo" className="button button-outline">
          {labels.another}
        </a>
      </div>
    </>
  );
}
