// The cancellation by the customer (R6, R68 to R70). Whoever has the code of the link may cancel:
// the code is the only proof, and nothing else from the browser says which appointment it is.
import { eq } from "drizzle-orm";
import { appointment, appointmentEvent } from "../db/business-schema";
import { withoutDetails } from "../db/errors";
import { readByHash, type PublicAppointment } from "./appointment";
import { isShortNotice } from "./calendar";
import { hashLinkCode, isLinkCode } from "./link-code";
import type { Database } from "./offer";

export type CancelResult =
  // Also when it already was: repeating the request has the same answer
  | { status: "canceled"; appointment: PublicAppointment }
  | { status: "too_late"; appointment: PublicAppointment } // R6
  | { status: "closed"; appointment: PublicAppointment } // completed or no-show
  | { status: "not_found" }; // malformed or unknown code

// "now" is when the request arrived (R69)
export async function cancelByCustomer(
  db: Database,
  code: string,
  now: Date,
): Promise<CancelResult> {
  if (!isLinkCode(code)) return { status: "not_found" };
  const hash = hashLinkCode(code);

  try {
    return await db.transaction(async (tx): Promise<CancelResult> => {
      // Simultaneous requests form a queue here, and each one reads the state that the one before
      // left. No other lock is taken, so there is no deadlock with book() or setBarberActive()
      const [locked] = await tx
        .select({
          id: appointment.id,
          status: appointment.status,
          startsAt: appointment.startsAt,
        })
        .from(appointment)
        .where(eq(appointment.cancelTokenHash, hash))
        .for("update");
      if (!locked) return { status: "not_found" };

      const answer = async (status: "canceled" | "too_late" | "closed") => ({
        status,
        appointment: (await readByHash(tx, hash))!.view,
      });
      switch (locked.status) {
        case "canceled_by_customer":
        case "canceled_by_shop":
          return answer("canceled");
        case "completed":
        case "no_show":
          return answer("closed"); // not in the table of section 4
        case "scheduled":
          if (isShortNotice(locked.startsAt, now)) return answer("too_late");
      }

      await tx
        .update(appointment)
        .set({ status: "canceled_by_customer" })
        .where(eq(appointment.id, locked.id));
      await tx.insert(appointmentEvent).values({
        appointmentId: locked.id,
        fromStatus: locked.status,
        toStatus: "canceled_by_customer",
        actor: "customer",
      });
      // R70: no notice
      return answer("canceled");
    });
  } catch (error) {
    throw withoutDetails(error);
  }
}
