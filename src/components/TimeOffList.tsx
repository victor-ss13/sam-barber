"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { removeTimeOffAction } from "@/app/(default)/equipe/barbeiros/[id]/folgas/actions";
import { ErrorMessage } from "@/components/ErrorMessage";
import type { Dictionary } from "@/i18n/pt";
import registerStyles from "@/styles/register.module.scss";
import styles from "./TimeOff.module.scss";

type TimeOffListProps = {
  items: { id: string; text: string; removable: boolean }[];
  remove: (id: string) => ReturnType<typeof removeTimeOffAction>;
  labels: Pick<
    Dictionary["timeOff"],
    | "empty"
    | "remove"
    | "removeText"
    | "removeConfirm"
    | "keep"
    | "removing"
    | "removed"
    | "started"
    | "gone"
    | "unknown"
    | "noScript"
  >;
};

export function TimeOffList({ items, remove, labels }: TimeOffListProps) {
  const [asking, setAsking] = useState("");
  const [news, setNews] = useState("");
  const [lost, setLost] = useState(false);
  const [pending, startTransition] = useTransition();
  const sending = useRef(false);
  const message = useRef<HTMLParagraphElement>(null);
  const question = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (news) message.current?.focus();
  }, [news]);
  useEffect(() => {
    if (asking) question.current?.focus();
  }, [asking, lost]);

  function ask(id: string) {
    setNews("");
    setLost(false);
    setAsking(id);
  }

  function confirm(id: string) {
    // A second click arrives before "pending" is on the screen
    if (sending.current) return;
    sending.current = true;
    setLost(false);
    startTransition(async () => {
      try {
        const { status } = await remove(id);
        setAsking("");
        const said = { removed: labels.removed, started: labels.started, not_found: labels.gone };
        setNews(said[status]);
      } catch (error) {
        unstable_rethrow(error);
        setLost(true);
      } finally {
        sending.current = false;
      }
    });
  }

  return (
    <>
      <noscript>
        <p>{labels.noScript}</p>
      </noscript>
      {news ? (
        <p ref={message} tabIndex={-1} className={styles.note}>
          {news}
        </p>
      ) : null}
      {items.length ? (
        <ul className={registerStyles.list}>
          {items.map((item) => (
            <li key={item.id} className={registerStyles.row}>
              <span className={registerStyles.info}>{item.text}</span>
              {item.removable && asking !== item.id ? (
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => ask(item.id)}
                >
                  {labels.remove}
                  <span className="sr-only"> {item.text}</span>
                </button>
              ) : null}
              {asking === item.id ? (
                <div className={styles.confirm}>
                  <p ref={question} tabIndex={-1}>
                    {labels.removeText}
                  </p>
                  <ErrorMessage>{lost && !pending ? labels.unknown : undefined}</ErrorMessage>
                  <div className={styles.actions}>
                    {/* Both with a border: the filled button of this page is the one of the hours */}
                    <button
                      type="button"
                      className="button button-outline"
                      aria-disabled={pending}
                      onClick={() => confirm(item.id)}
                    >
                      {pending ? labels.removing : labels.removeConfirm}
                    </button>
                    <button
                      type="button"
                      className="button button-outline"
                      aria-disabled={pending}
                      onClick={() => {
                        if (!pending) setAsking("");
                      }}
                    >
                      {labels.keep}
                    </button>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p>{labels.empty}</p>
      )}
      <p role="status" className="sr-only">
        {pending ? labels.removing : ""}
      </p>
    </>
  );
}
