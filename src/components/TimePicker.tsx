import { CheckIcon } from "@/components/CheckIcon";
import styles from "./Booking.module.scss";

type TimePickerProps = { legend: string; groups: { title: string; times: string[] }[] };

// One group of radios (same name), shown in up to three parts of the day.
// Outside any form for now: the chosen time goes nowhere until slice 4.
export function TimePicker({ legend, groups }: TimePickerProps) {
  return (
    <fieldset className={styles.times}>
      <legend>{legend}</legend>
      {groups.map(({ title, times }) => (
        <div key={title} role="group" aria-label={title}>
          <p className={styles.partTitle} aria-hidden="true">
            {title}
          </p>
          <div className={styles.timeGrid}>
            {times.map((time) => (
              <label key={time} className={styles.time}>
                <input type="radio" name="hora" value={time} />
                <CheckIcon />
                {time}
              </label>
            ))}
          </div>
        </div>
      ))}
    </fieldset>
  );
}
