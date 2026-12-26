"use client";

import { useRouter } from "next/navigation";
import { startTransition, useOptimistic } from "react";
import { CheckIcon } from "@/components/CheckIcon";
import styles from "./Booking.module.scss";

type DayPickerProps = {
  path: string;
  choices: Record<string, string>; // the steps before
  days: { date: string; weekday: string; number: number; fullName: string; free: boolean }[];
  selected: string | null;
  labels: { legend: string; noTimes: string; submit: string };
};

export function DayPicker({ path, choices, days, selected, labels }: DayPickerProps) {
  const router = useRouter();
  // Marks the day at once; when the server answers, "selected" is the truth again
  const [marked, setMarked] = useOptimistic(selected);

  function choose(date: string) {
    startTransition(() => {
      setMarked(date);
      // replace: the arrow keys pass by several days, and "back" must leave this step
      router.replace(`${path}?${new URLSearchParams({ ...choices, dia: date })}`, {
        scroll: false,
      });
    });
  }

  return (
    <form action={path}>
      {Object.entries(choices).map(([key, value]) => (
        <input key={key} type="hidden" name={key} value={value} />
      ))}
      <fieldset className={styles.days}>
        <legend className="sr-only">{labels.legend}</legend>
        {days.map(({ date, weekday, number, fullName, free }) => (
          <label key={date} className={styles.day}>
            <input
              type="radio"
              name="dia"
              value={date}
              checked={marked === date}
              disabled={!free}
              onChange={() => choose(date)}
            />
            <span className="sr-only">{fullName}</span>
            <span aria-hidden="true">{weekday}</span>
            <span aria-hidden="true" className={styles.dayNumber}>
              {number}
            </span>
            {free ? <CheckIcon /> : <span className={styles.noTimes}>{labels.noTimes}</span>}
          </label>
        ))}
      </fieldset>
      <noscript>
        <button type="submit" className="button button-outline">
          {labels.submit}
        </button>
      </noscript>
    </form>
  );
}
