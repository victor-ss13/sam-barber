import styles from "@/components/Booking.module.scss";
import { Brand } from "@/components/Brand";

// A plain <a>, not <Link>: Link asks for the page in advance, and that request carries the address
// of the current one, which on /agendamento has the code
export function BookingHeader({ backToSite }: { backToSite: string }) {
  return (
    <header className={`container ${styles.header}`}>
      <Brand />
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className="link-tap">
        {backToSite}
      </a>
    </header>
  );
}
