import type { ReactNode } from "react";
import { BookingMemory } from "@/components/BookingMemory";

// Keeps what was typed between the steps, as in /agendar. It reads nothing: the page checks who is
// looking
export default function NewBookingLayout({ children }: { children: ReactNode }) {
  return <BookingMemory>{children}</BookingMemory>;
}
