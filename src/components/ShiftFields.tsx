// One shift of the barber form: its days, its times and the optional break
import { useState } from "react";
import { dayField, shiftField, weekdays } from "@/app/(default)/equipe/barbeiros/form-state";
import { ErrorIcon } from "@/components/ErrorIcon";
import { Field } from "@/components/Field";
import type { Dictionary } from "@/i18n/pt";
import type { Weekday } from "@/server/staff/schedule";
import type { Shift, ShiftError } from "@/server/staff/shifts";
import styles from "./BarberForm.module.scss";

type ShiftFieldsProps = {
  id: string;
  index: number;
  initial: Shift;
  days: Weekday[];
  errors: ShiftError[];
  halfTyped: string[]; // ids of fields
  onToggle: (weekday: Weekday, checked: boolean) => void;
  onRemove?: () => void;
  labels: Dictionary["barbers"]["form"];
};

type TimeField = "start" | "end" | "breakStart" | "breakEnd";

export function ShiftFields(props: ShiftFieldsProps) {
  const { id, index, initial, days, errors, halfTyped, onToggle, onRemove, labels } = props;
  const [hasBreak, setHasBreak] = useState(initial.break !== null);
  const text = labels.errors.shifts;

  function errorOf(field: TimeField) {
    if (halfTyped.includes(`${id}-${field}`)) return text.invalid_time;
    const code = errors.find((error) => error.field === field)?.code;
    if (!code || code === "malformed") return undefined;
    return code === "incomplete" ? text.incomplete[field] : text[code];
  }
  const daysCode = errors.find(({ field }) => field === "days")?.code;
  const daysError =
    daysCode === "no_days" || daysCode === "repeated_day" ? text[daysCode] : undefined;

  const time = (field: TimeField, value = "") => (
    <Field
      id={`${id}-${field}`}
      name={shiftField(index, field)}
      label={labels[field]}
      error={errorOf(field)}
      type="time"
      step={900}
      defaultValue={value}
      // Not sent, but still there if the person marks the break again
      disabled={field.startsWith("break") && !hasBreak}
    />
  );

  return (
    <fieldset className={styles.shift} data-shift>
      <legend>
        {labels.shift} {index + 1}
      </legend>
      <fieldset className={styles.days}>
        <legend>{labels.days}</legend>
        {weekdays.map((weekday, position) => (
          <label key={weekday} className={styles.check}>
            <input type="hidden" name={dayField(index, weekday)} value="" />
            <input
              type="checkbox"
              name={dayField(index, weekday)}
              checked={days.includes(weekday)}
              onChange={(event) => onToggle(weekday, event.target.checked)}
              aria-invalid={daysError ? "true" : undefined}
              // On the first one only, which gets the focus: once is enough
              aria-describedby={daysError && !position ? `${id}-days-error` : undefined}
            />
            <span aria-hidden="true">{labels.weekdaysShort[weekday]}</span>
            <span className="sr-only">{labels.weekdays[weekday]}</span>
          </label>
        ))}
        {daysError ? (
          <p id={`${id}-days-error`} className={styles.error}>
            <ErrorIcon />
            {daysError}
          </p>
        ) : null}
      </fieldset>
      <div className={styles.times}>
        {time("start", initial.start)}
        {time("end", initial.end)}
      </div>
      <label className={`${styles.check} ${styles.hasBreak}`}>
        <input type="hidden" name={shiftField(index, "break")} value="" />
        <input
          type="checkbox"
          name={shiftField(index, "break")}
          checked={hasBreak}
          onChange={(event) => setHasBreak(event.target.checked)}
        />
        {labels.hasBreak}
      </label>
      <div className={`${styles.times} ${styles.breakTimes}`} hidden={!hasBreak}>
        {time("breakStart", initial.break?.start)}
        {time("breakEnd", initial.break?.end)}
      </div>
      {onRemove ? (
        <button type="button" className="link-tap" onClick={onRemove}>
          {labels.removeShift}
          <span className="sr-only"> {index + 1}</span>
        </button>
      ) : null}
    </fieldset>
  );
}
