import type { ReactNode } from "react";
import { AppointmentNewsProvider } from "@/components/AppointmentNews";

// Stays mounted between the page of the cancellation and the details, so the answer of the first
// reaches the second in memory only: not in the address, in a cookie or in the storage.
// It reads nothing: each page checks who is looking
export default function AgendaItemLayout({ children }: { children: ReactNode }) {
  return <AppointmentNewsProvider>{children}</AppointmentNewsProvider>;
}
