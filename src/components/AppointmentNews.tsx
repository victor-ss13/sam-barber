"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { CheckIcon } from "@/components/CheckIcon";
import type { AppointmentStatus } from "@/server/db/business-schema";
import agendaStyles from "./Agenda.module.scss";
import styles from "./Booking.module.scss";

export type News = {
  text: string;
  // Only for what worked: the state it is about. The state on the screen always comes from the
  // server, so the message waits for it, and leaves when another person changes it again
  about?: AppointmentStatus;
  messages?: { title: string; text: string }[]; // R32
};

const NewsContext = createContext<[News | null, (news: News | null) => void]>([null, () => {}]);

export function AppointmentNewsProvider({ children }: { children: ReactNode }) {
  return <NewsContext value={useState<News | null>(null)}>{children}</NewsContext>;
}
export const useSetNews = () => useContext(NewsContext)[1];

export function AppointmentNews({ status }: { status: AppointmentStatus }) {
  const [news] = useContext(NewsContext);
  const line = useRef<HTMLParagraphElement>(null);
  const shown = news && (!news.about || news.about === status) ? news : null;

  // The button that had the focus is gone
  useEffect(() => {
    if (shown) line.current?.focus();
  }, [shown]);

  if (!shown) return null;
  return (
    <>
      <p ref={line} tabIndex={-1} className={shown.about ? styles.done : agendaStyles.notice}>
        {shown.about ? <CheckIcon /> : null}
        {shown.text}
      </p>
      {shown.messages?.map((message) => (
        <section key={message.title} className={styles.message}>
          <h2>{message.title}</h2>
          <p>{message.text}</p>
        </section>
      ))}
    </>
  );
}
