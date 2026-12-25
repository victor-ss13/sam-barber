import type { BarberErrors } from "@/server/staff/barbers";

// Field names of the hours: d{weekday}p{0|1}{start|end}
export type BarberValues = { name: string; hours: Record<string, string> };

export type BarberFormErrors = {
  name?: NonNullable<BarberErrors["name"]> | "duplicate";
  hours?: BarberErrors["hours"];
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

export const weekdays = [0, 1, 2, 3, 4, 5, 6] as const;
export const fieldName = (weekday: number, period: number, end: "start" | "end") =>
  `d${weekday}p${period}${end}`;
