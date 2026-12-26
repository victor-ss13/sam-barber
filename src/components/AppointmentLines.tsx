// The appointments that a time off cancels, or that the working hours no longer hold
import Link from "next/link";
import type { AppointmentLine } from "@/app/(default)/equipe/time-off-view";
import { Masked } from "@/components/Masked";
import styles from "@/styles/register.module.scss";

type Props = { items: AppointmentLine[]; hrefOf?: (id: string) => string };

export function AppointmentLines({ items, hrefOf }: Props) {
  return (
    <ul className={styles.list}>
      {items.map(({ id, when, serviceName, customer }) => {
        const content = (
          <span className={styles.info}>
            <span>{when}</span> <span>{serviceName}</span>{" "}
            <span className={styles.details}>
              <Masked shown={customer.shown} spoken={customer.spoken} />
            </span>
          </span>
        );
        return (
          <li key={id}>
            {hrefOf ? (
              <Link href={hrefOf(id)} prefetch={false} className={styles.linkRow}>
                {content}
              </Link>
            ) : (
              <div className={styles.row}>{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
