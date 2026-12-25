"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react";
import {
  blankShift,
  shiftCount,
  weekdays,
  type BarberFormState,
  type BarberValues,
} from "@/app/(default)/equipe/barbeiros/form-state";
import { ErrorMessage } from "@/components/ErrorMessage";
import { Field } from "@/components/Field";
import { ShiftFields } from "@/components/ShiftFields";
import type { Dictionary } from "@/i18n/pt";
import type { Weekday } from "@/server/staff/schedule";
import type { Shift } from "@/server/staff/shifts";
import styles from "./BarberForm.module.scss";

type BarberFormProps = {
  action: (previous: BarberFormState, formData: FormData) => Promise<BarberFormState>;
  initialValues: BarberValues;
  labels: Dictionary["barbers"]["form"];
};

// The number stays with the shift when another one is removed: what was typed, and the errors
// of the last answer, follow it
type ShiftOnScreen = { id: number; initial: Shift; days: Weekday[] };

const list = new Intl.ListFormat("pt-BR");

export function BarberForm({ action, initialValues, labels }: BarberFormProps) {
  const [state, formAction, pending] = useActionState(action, {
    values: initialValues,
    errors: {},
  });
  // Only the days are kept here, because marking one may change another shift. The times stay in
  // the fields. After an error nothing is cleared, so state.values only fills in the first render
  const [shifts, setShifts] = useState<ShiftOnScreen[]>(() =>
    state.values.shifts.map((initial, id) => ({ id, initial, days: initial.days })),
  );
  const [nextId, setNextId] = useState(shifts.length);
  const [sentIds, setSentIds] = useState(() => shifts.map(({ id }) => id));
  const [moved, setMoved] = useState("");
  // Half-typed times, which only the browser can see
  const [halfTyped, setHalfTyped] = useState<string[]>([]);
  const form = useRef<HTMLFormElement>(null);
  const focusShift = useRef<number | null>(null);

  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]:enabled')?.focus();
  }, [state, halfTyped]);

  // After adding or removing: the new shift, or the one that took the place of the old
  useEffect(() => {
    if (focusShift.current === null) return;
    form.current
      ?.querySelectorAll("[data-shift]")
      [focusShift.current]?.querySelector<HTMLElement>('input[type="checkbox"]')
      ?.focus();
    focusShift.current = null;
  }, [shifts]);

  function submit(event: FormEvent<HTMLFormElement>) {
    // React clears a form after its action, except when the action is called like this
    event.preventDefault();
    // A time with only the hour typed is sent as "", the same as one left blank
    const bad = [
      ...event.currentTarget.querySelectorAll<HTMLInputElement>('input[type="time"]:enabled'),
    ]
      .filter((input) => input.validity.badInput)
      .map((input) => input.id);
    setHalfTyped(bad);
    if (bad.length) return;

    const data = new FormData(event.currentTarget);
    setSentIds(shifts.map(({ id }) => id));
    startTransition(() => formAction(data));
  }

  // A day is in one shift only: marking it here takes it out of the other
  function toggle(index: number, weekday: Weekday, checked: boolean) {
    const wasElsewhere = shifts.some(({ days }, n) => n !== index && days.includes(weekday));
    setShifts(
      shifts.map((shift, n) => {
        const others = shift.days.filter((day) => day !== weekday);
        return { ...shift, days: n === index && checked ? [...others, weekday] : others };
      }),
    );
    setMoved(
      checked && wasElsewhere ? `${labels.weekdays[weekday]} ${labels.movedTo} ${index + 1}.` : "",
    );
  }

  function add() {
    focusShift.current = shifts.length;
    setShifts([...shifts, { id: nextId, initial: blankShift, days: [] }]);
    setNextId(nextId + 1);
    setMoved("");
  }

  function remove(index: number) {
    focusShift.current = Math.min(index, shifts.length - 2);
    setShifts(shifts.filter((_, n) => n !== index));
    setMoved("");
  }

  const { errors } = state;
  const malformed = errors.shifts?.some(({ code }) => code === "malformed");
  const daysOff = weekdays.filter((day) => !shifts.some(({ days }) => days.includes(day)));

  return (
    <form ref={form} action={formAction} onSubmit={submit} noValidate>
      <ErrorMessage>{malformed ? labels.malformed : ""}</ErrorMessage>
      <Field
        id="name"
        name="name"
        label={labels.name}
        error={errors.name ? labels.errors.name[errors.name] : undefined}
        type="text"
        autoComplete="off"
        defaultValue={state.values.name}
        aria-required="true"
      />

      <h2 className={styles.title}>{labels.hoursTitle}</h2>
      <p>{labels.hoursHint}</p>
      <input type="hidden" name={shiftCount} value={shifts.length} />
      {shifts.map(({ id, initial, days }, index) => (
        <ShiftFields
          key={id}
          id={`shift-${id}`}
          index={index}
          initial={initial}
          days={days}
          errors={(errors.shifts ?? []).filter(
            ({ shift }) => shift !== null && sentIds[shift] === id,
          )}
          halfTyped={halfTyped}
          onToggle={(weekday, checked) => toggle(index, weekday, checked)}
          onRemove={shifts.length > 1 ? () => remove(index) : undefined}
          labels={labels}
        />
      ))}
      <p role="status" className="sr-only">
        {moved}
      </p>
      {daysOff.length && shifts.length < weekdays.length ? (
        <button type="button" className="button button-outline" onClick={add}>
          {labels.addShift}
        </button>
      ) : null}
      {daysOff.length ? (
        <p>
          {labels.daysOff} {list.format(daysOff.map((day) => labels.weekdays[day].toLowerCase()))}.
        </p>
      ) : null}
      <div className={styles.submit}>
        <button
          type="submit"
          className="button"
          aria-disabled={pending}
          onClick={(event: MouseEvent) => pending && event.preventDefault()}
        >
          {pending ? labels.pending : labels.submit}
        </button>
      </div>
    </form>
  );
}
