// The symbol and the name, in the header of the home page, of the booking and of the customer
import { BarberPole } from "@/components/BarberPole";
import { site } from "@/config/site";
import styles from "./Booking.module.scss";

export function Brand() {
  return (
    <span className={styles.brand}>
      <BarberPole variant="header" />
      {site.name}
    </span>
  );
}
