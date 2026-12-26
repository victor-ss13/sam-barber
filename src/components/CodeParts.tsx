// The pieces of every screen that asks for a code
import { Field } from "@/components/Field";
import styles from "./Booking.module.scss";

// R32 and R45: always labeled as simulated
export function SimulatedMessage({ title, text }: { title: string; text: string }) {
  return (
    <section className={styles.message} aria-label={title}>
      <h2>{title}</h2>
      <p>{text}</p>
    </section>
  );
}

type CodeFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  pending: boolean;
};

export function CodeField({ id, label, value, onChange, pending }: CodeFieldProps) {
  return (
    // No maxLength: it would cut a code pasted with a space
    <Field
      id={id}
      label={label}
      type="text"
      inputMode="numeric"
      autoComplete="one-time-code"
      readOnly={pending}
      aria-required="true"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

type AskAgainProps = { left: number; label: string; waiting: string; onAsk: () => void };

export function AskAgain({ left, label, waiting, onAsk }: AskAgainProps) {
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  return left > 0 ? (
    // The count is not read by a screen reader at every second
    <p>
      {waiting} {clock}
    </p>
  ) : (
    <p>
      <button type="button" className="link-tap" onClick={onAsk}>
        {label}
      </button>
    </p>
  );
}
