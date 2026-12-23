// "Status: icon and word" (DESIGN.md), never only the color
import styles from "@/styles/register.module.scss";

export function ActiveStatus({
  active,
  labels,
}: {
  active: boolean;
  labels: { active: string; inactive: string };
}) {
  return (
    <span className={active ? styles.active : styles.inactive}>
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="8.5" stroke="currentColor" strokeWidth="2" />
        <path d={active ? "M6 10.5l3 3 5-6" : "M6 10h8"} stroke="currentColor" strokeWidth="2" />
      </svg>
      {active ? labels.active : labels.inactive}
    </span>
  );
}
