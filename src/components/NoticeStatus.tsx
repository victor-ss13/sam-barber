// R30: icon and word, never only the color. A failure gets more attention than the others
import styles from "./Booking.module.scss";

const drawings = {
  simulated: "M7 10h6",
  sent: "M6 10.5l3 3 5-6",
  failed: "M10 5.5v5.5M10 13.5v1",
};

export function NoticeStatus({ status, label }: { status: keyof typeof drawings; label: string }) {
  const style = { simulated: styles.status, sent: styles.statusDone, failed: styles.statusFailed };
  return (
    <span className={style[status]}>
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth="2" />
        <path d={drawings[status]} stroke="currentColor" strokeWidth="2" />
      </svg>
      <span>{label}</span>
    </span>
  );
}
