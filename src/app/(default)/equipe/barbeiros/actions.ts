"use server";

// Public POST endpoints, all of them: each one checks the role before anything else. They
// only translate between HTTP and src/server/staff/.
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { requireRole } from "@/app/_auth/require-role";
import { requireViewer } from "@/app/_auth/require-viewer";
import { hashPassword } from "@/server/auth";
import { listOutsideHours } from "@/server/booking/outside-hours";
import { getDb } from "@/server/db/client";
import {
  changeBarberEmail,
  createBarberAccess,
  newProvisionalPassword,
} from "@/server/staff/barber-access";
import {
  createBarber,
  setBarberActive,
  updateBarber,
  type BarberErrors,
} from "@/server/staff/barbers";
import { hoursFromShifts, maxShifts, type ShiftError } from "@/server/staff/shifts";
import {
  blankShift,
  dayField,
  shiftCount,
  shiftField,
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
  // Each checkbox has a hidden field with its name, so nothing at all means that it got lost
  const checked = (field: string) => {
    const sent = formData.getAll(field);
    return sent.length ? sent.includes("on") : null;
  };
  const readShift = (shift: number) => {
    const days = weekdays.map((weekday) => checked(dayField(shift, weekday)));
    const hasBreak = checked(shiftField(shift, "break"));
    return {
      days: days.includes(null) ? null : weekdays.filter((_, index) => days[index]),
      start: formData.get(shiftField(shift, "start")),
      end: formData.get(shiftField(shift, "end")),
      break: hasBreak
        ? {
            start: formData.get(shiftField(shift, "breakStart")),
            end: formData.get(shiftField(shift, "breakEnd")),
          }
        : hasBreak === null
          ? undefined
          : null,
    };
  };
  const count = Number(formData.get(shiftCount));
  return {
    name: typeof name === "string" ? name : "",
    shifts:
      Number.isInteger(count) && count >= 1 && count <= maxShifts
        ? Array.from({ length: count }, (_, shift) => readShift(shift))
        : null,
  };
}

type Input = ReturnType<typeof readInput>;

// With wrong shifts the hours are null, which createBarber and updateBarber refuse: nothing is
// written, and the errors of the name still come in the same answer
function toBarber({ name, shifts }: Input) {
  const week = hoursFromShifts(shifts);
  return {
    barber: { name, hours: week.ok ? week.hours : null },
    shiftErrors: week.ok ? undefined : week.errors,
  };
}

// The typed text goes back with the errors, for a form sent before the JavaScript is ready
function failed(input: Input, errors: BarberFormState["errors"]): BarberFormState {
  const text = (value: FormDataEntryValue | null) => (typeof value === "string" ? value : "");
  const shifts = (input.shifts ?? []).map((shift) => ({
    days: shift.days ?? [],
    start: text(shift.start),
    end: text(shift.end),
    break: shift.break ? { start: text(shift.break.start), end: text(shift.break.end) } : null,
  }));
  return { values: { name: input.name, shifts: shifts.length ? shifts : [blankShift] }, errors };
}

function invalid(
  input: Input,
  errors: BarberErrors,
  shiftErrors: ShiftError[] | undefined,
): BarberFormState {
  // parseSchedule has the last word. If it refuses what the shifts accepted, say so
  const refused: ShiftError[] | undefined = errors.hours && [
    { shift: null, field: null, code: "malformed" },
  ];
  return failed(input, { name: errors.name, shifts: shiftErrors ?? refused });
}

export async function createBarberAction(
  _previous: BarberFormState,
  formData: FormData,
): Promise<BarberFormState> {
  await requireRole(["admin"], route);
  const input = readInput(formData);
  const { barber, shiftErrors } = toBarber(input);
  const result = await createBarber(getDb(), barber);
  if (result.status === "duplicate_name") return failed(input, { name: "duplicate" });
  if (result.status === "invalid") return invalid(input, result.errors, shiftErrors);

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
  const { barber, shiftErrors } = toBarber(input);
  const result = await updateBarber(getDb(), id, barber);
  if (result.status === "not_found") notFound();
  if (result.status === "duplicate_name") return failed(input, { name: "duplicate" });
  if (result.status === "invalid") return invalid(input, result.errors, shiftErrors);

  revalidatePath(route, "layout");
  // R26 and R91: nothing was canceled. The admin stays to see what is left outside
  const viewer = await requireViewer(route, ["admin"]);
  const outside = await listOutsideHours(getDb(), viewer, id, new Date());
  redirect(outside?.length ? `${route}/${id}?salvo=${Date.now()}` : route);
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
