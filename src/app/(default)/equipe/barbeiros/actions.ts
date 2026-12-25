"use server";

// Public POST endpoints, all of them: each one checks the role before anything else. They
// only translate between HTTP and src/server/staff/.
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { requireRole } from "@/app/_auth/require-role";
import { hashPassword } from "@/server/auth";
import { getDb } from "@/server/db/client";
import {
  changeBarberEmail,
  createBarberAccess,
  newProvisionalPassword,
} from "@/server/staff/barber-access";
import { createBarber, setBarberActive, updateBarber } from "@/server/staff/barbers";
import {
  fieldName,
  weekdays,
  type AccessState,
  type ActiveState,
  type BarberFormState,
} from "./form-state";

const route = "/equipe/barbeiros";

// A field that was not sent stays null: the rules refuse it as malformed. Turning it into ""
// would read as "does not work on this day" and erase the hours
function readInput(formData: FormData) {
  const name = formData.get("name");
  return {
    name: typeof name === "string" ? name : "",
    hours: weekdays.map((weekday) => ({
      weekday,
      periods: [0, 1].map((period) => ({
        start: formData.get(fieldName(weekday, period, "start")),
        end: formData.get(fieldName(weekday, period, "end")),
      })),
    })),
  };
}

// The typed text goes back with the errors: React clears the form after an action
function failed(
  input: ReturnType<typeof readInput>,
  errors: BarberFormState["errors"],
): BarberFormState {
  const hours: Record<string, string> = {};
  for (const { weekday, periods } of input.hours) {
    periods.forEach(({ start, end }, period) => {
      hours[fieldName(weekday, period, "start")] = typeof start === "string" ? start : "";
      hours[fieldName(weekday, period, "end")] = typeof end === "string" ? end : "";
    });
  }
  return { values: { name: input.name, hours }, errors };
}

export async function createBarberAction(
  _previous: BarberFormState,
  formData: FormData,
): Promise<BarberFormState> {
  await requireRole(["admin"], route);
  const input = readInput(formData);
  const result = await createBarber(getDb(), input);
  if (result.status === "duplicate_name") return failed(input, { name: "duplicate" });
  if (result.status === "invalid") return failed(input, result.errors);

  revalidatePath(route, "layout");
  redirect(route);
}

export async function updateBarberAction(
  id: string,
  _previous: BarberFormState,
  formData: FormData,
): Promise<BarberFormState> {
  await requireRole(["admin"], route);
  const input = readInput(formData);
  const result = await updateBarber(getDb(), id, input);
  if (result.status === "not_found") notFound();
  if (result.status === "duplicate_name") return failed(input, { name: "duplicate" });
  if (result.status === "invalid") return failed(input, result.errors);

  revalidatePath(route, "layout");
  redirect(route);
}

export async function setBarberActiveAction(id: string, active: boolean): Promise<ActiveState> {
  await requireRole(["admin"], route);
  const result = await setBarberActive(getDb(), id, active === true);
  if (result.status === "not_found") notFound();
  if (result.status === "has_appointments") return { error: "has_appointments" };

  revalidatePath(route, "layout");
  redirect(route);
}

// The three actions of the access take no previous state: it would carry the provisional
// password back to the server. None redirects: the password is shown where it was asked

const textOf = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
};

export async function createAccessAction(id: string, formData: FormData): Promise<AccessState> {
  await requireRole(["admin"], route);
  const email = textOf(formData, "email");
  const result = await createBarberAccess(getDb(), hashPassword, id, email);
  if (result.status === "not_found") notFound();
  if (result.status === "invalid") return { email, error: result.errors.email };
  if (result.status === "email_taken") return { email, error: "taken" };
  if (result.status === "already_has_access") return { error: "stale" };

  revalidatePath(route, "layout");
  return { done: "password", password: result.password };
}

export async function changeEmailAction(id: string, formData: FormData): Promise<AccessState> {
  await requireRole(["admin"], route);
  const email = textOf(formData, "email");
  const result = await changeBarberEmail(getDb(), id, email);
  if (result.status === "not_found") notFound();
  if (result.status === "invalid") return { email, error: result.errors.email };
  if (result.status === "email_taken") return { email, error: "taken" };
  if (result.status === "no_access") return { error: "stale" };

  revalidatePath(route, "layout");
  return { done: "email" };
}

export async function newPasswordAction(id: string): Promise<AccessState> {
  await requireRole(["admin"], route);
  const result = await newProvisionalPassword(getDb(), hashPassword, id);
  if (result.status === "not_found") notFound();
  if (result.status === "no_access") return { error: "stale" };

  revalidatePath(route, "layout");
  return { done: "password", password: result.password };
}
