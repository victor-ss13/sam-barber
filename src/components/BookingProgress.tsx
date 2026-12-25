import styles from "./Booking.module.scss";

type BookingProgressProps = { current: number; total: number; label: string };

export function BookingProgress({ current, total, label }: BookingProgressProps) {
  return (
    <div className={styles.progress}>
      <p>{label}</p>
      <div className={styles.bars} aria-hidden="true">
        {Array.from({ length: total }, (_, index) => (
          <span key={index} className={index < current ? styles.barDone : styles.bar} />
        ))}
      </div>
    </div>
  );
}
