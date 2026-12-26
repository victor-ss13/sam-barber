// The step of the booking by the staff. The same decision of /agendar, with two differences: who
// books decides whose times are read (R15, R81), and a barber has no step to choose a barber.
import { cache } from "react";
import type { Viewer } from "@/server/auth/viewer";
import { findStaffChosenTime, findStaffFreeTimes } from "@/server/booking/staff-booking";
import { getDb } from "@/server/db/client";
import { decideStep, type Choices, type Step } from "../../../agendar/load-step";

export type StaffStep = Step | { step: "no_hours" };

const loadCached = cache(
  async (
    viewer: Viewer,
    serviceId?: string,
    barberId?: string,
    date?: string,
    time?: string,
    back?: string,
  ): Promise<StaffStep> => {
    const db = getDb();
    const choices: Choices = { serviceId, barberId, date, time, back };
    if (viewer.role === "barber") {
      // Whatever the address says, it is their own agenda, and "2" is a step they do not have
      choices.barberId = viewer.barberId;
      if (back === "2") delete choices.back;
    }
    const step = await decideStep(db, choices, new Date(), {
      free: (choice) => findStaffFreeTimes(db, viewer, choice),
      chosen: (choice) => findStaffChosenTime(db, viewer, choice),
    });
    // The only way for a barber to reach the list of barbers: they have no working hours
    return viewer.role === "barber" && step.step === 2 ? { step: "no_hours" } : step;
  },
);

export const loadStaffStep = (viewer: Viewer, { serviceId, barberId, date, time, back }: Choices) =>
  loadCached(viewer, serviceId, barberId, date, time, back);
