import { CheckIcon } from "@/components/CheckIcon";
import { ChoiceForm } from "@/components/ChoiceForm";
import styles from "./Booking.module.scss";

type TimePickerProps = {
  path: string;
  groups: { title: string; times: string[] }[];
  chosen?: string; // before "Voltar"
  previous: Record<string, string>;
  problem?: string;
  labels: { legend: string; missing: string; submit: string };
};

// One group of radios (same name), shown in up to three parts of the day
export function TimePicker({ path, groups, chosen, previous, problem, labels }: TimePickerProps) {
  return (
    <ChoiceForm path={path} previous={previous} problem={problem} labels={labels} fixedSubmit>
      <fieldset className={styles.times}>
        <legend>{labels.legend}</legend>
        {groups.map(({ title, times }) => (
          <div key={title} role="group" aria-label={title}>
            <p className={styles.partTitle} aria-hidden="true">
              {title}
            </p>
            <div className={styles.timeGrid}>
              {times.map((time) => (
                <label key={time} className={styles.time}>
                  <input
                    type="radio"
                    name="hora"
                    value={time}
                    required
                    defaultChecked={time === chosen}
                  />
                  <CheckIcon />
                  {time}
                </label>
              ))}
            </div>
          </div>
        ))}
      </fieldset>
    </ChoiceForm>
  );
}
