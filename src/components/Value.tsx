// A value that is shown but not typed, in a form
import styles from "./Booking.module.scss";

export function Value({ label, value }: { label: string; value: string }) {
  return (
    <dl className={styles.value}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </dl>
  );
}
