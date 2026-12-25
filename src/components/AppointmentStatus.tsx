// "Status: icon and word" (DESIGN.md), never only the color
import styles from "./Booking.module.scss";

const drawings = {
  awaiting: "M5.5 10h1.5M9.25 10h1.5M13 10h1.5", // R73: a reminder of the agenda, not a state
  scheduled: "M10 5.5V10l3 2",
  completed: "M6 10.5l3 3 5-6",
  no_show: "M6 10h8",
  canceled_by_customer: "M7 7l6 6M13 7l-6 6",
  canceled_by_shop: "M7 7l6 6M13 7l-6 6",
};

const classes: Partial<Record<keyof typeof drawings, string>> = {
  completed: styles.statusDone,
  awaiting: styles.statusAwaiting,
};

export function AppointmentStatus({
  status,
  label,
}: {
  status: keyof typeof drawings;
  label: string;
}) {
  return (
    <span className={classes[status] ?? styles.status}>
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth="2" />
        <path d={drawings[status]} stroke="currentColor" strokeWidth="2" />
      </svg>
      <span>{label}</span>
    </span>
  );
}
