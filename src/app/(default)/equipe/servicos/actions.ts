"use server";

// Server Actions are public POST endpoints: anyone can call them, with any arguments, not
// only through the form. So each one checks the role itself, before anything else, and
// treats id and form fields as untrusted text. Like a controller action: it translates
// between HTTP and src/server/catalog/, and has no rule of its own.
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { requireRole } from "@/app/_auth/require-role";
import {
  createService,
  setServiceActive,
  updateService,
  type ServiceInput,
} from "@/server/catalog/services";
import { getDb } from "@/server/db/client";
import type { FormState } from "./form-state";

const route = "/equipe/servicos";

// FormData values are text, a File or missing. Anything else than text counts as empty.
function readInput(formData: FormData): ServiceInput {
  const text = (key: string) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : "";
  };
  return { name: text("name"), duration: text("duration"), price: text("price") };
}

type Failure = { status: "invalid"; errors: FormState["errors"] } | { status: "duplicate_name" };

// The typed text goes back with the errors: React clears the form after an action
function failed(input: ServiceInput, result: Failure): FormState {
  return {
    values: input,
    errors: result.status === "invalid" ? result.errors : { name: "duplicate" },
  };
}

export async function createServiceAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole(["admin"], route);
  const input = readInput(formData);
  const result = await createService(getDb(), input);
  if (result.status !== "created") return failed(input, result);

  revalidatePath(route);
  redirect(`${route}?salvo=${Date.now()}`);
}

// The id arrives already fixed by .bind(null, id) in the page, but it travels through the
// client like any other argument: src/server/catalog/ validates it.
export async function updateServiceAction(
  id: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireRole(["admin"], route);
  const input = readInput(formData);
  const result = await updateService(getDb(), id, input);
  if (result.status === "not_found") notFound();
  if (result.status !== "updated") return failed(input, result);

  revalidatePath(route);
  redirect(`${route}?salvo=${Date.now()}`);
}

// R27 and R51: the only "removal" is turning the service off, and it can be turned on again
export async function setServiceActiveAction(id: string, active: boolean) {
  await requireRole(["admin"], route);
  // Not "Boolean(active)": only the real true turns it on
  const result = await setServiceActive(getDb(), id, active === true);
  if (result.status === "not_found") notFound();

  revalidatePath(route);
  redirect(route);
}
