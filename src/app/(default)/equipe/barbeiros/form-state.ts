import type { BarberErrors } from "@/server/staff/barbers";
import type { Weekday } from "@/server/staff/schedule";
import type { Shift, ShiftError } from "@/server/staff/shifts";

export type BarberValues = { name: string; shifts: Shift[] };

export type BarberFormErrors = {
  name?: NonNullable<BarberErrors["name"]> | "duplicate";
  shifts?: ShiftError[];
};

export type BarberFormState = { values: BarberValues; errors: BarberFormErrors };

// "password" only travels from the action to the screen, once. It never goes back
export type AccessState = {
  email?: string;
  error?: "required" | "invalid" | "taken" | "stale";
  done?: "password" | "email";
  password?: string;
};

// Why the barber was not deactivated (R27)
export type ActiveState = { error?: "has_appointments" };

export const weekdays: Weekday[] = [1, 2, 3, 4, 5, 6, 0]; // Monday first; 0 is Sunday
export const blankShift: Shift = { days: [], start: "", end: "", break: null };

// Field names of the shifts. The form also sends how many there are, and each checkbox comes
// with a hidden field of the same name: an unchecked box is then different from one that got lost
export const shiftCount = "shifts";
export const dayField = (shift: number, weekday: Weekday) => `s${shift}d${weekday}`;
export const shiftField = (
  shift: number,
  field: "start" | "end" | "break" | "breakStart" | "breakEnd",
) => `s${shift}${field}`;
