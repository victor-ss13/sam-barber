import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import {
  createServiceAction,
  setServiceActiveAction,
  updateServiceAction,
} from "@/app/(default)/equipe/servicos/actions";
import type { FormState } from "@/app/(default)/equipe/servicos/form-state";
import { getPool } from "@/server/db/client";
import { createUser, signIn } from "./helpers";

// The Next functions that the actions depend on. redirect, forbidden and notFound throw in
// Next, so the mocks throw too: the test sees where the action stopped.
const request = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => request.headers }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
  forbidden: () => {
    throw new Error("forbidden");
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));

const empty: FormState = { values: { name: "", duration: "", price: "" }, errors: {} };
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const fields = { name: "Corte", duration: "30", price: "50,00" };

async function signInAs(role: "admin" | "barber" | "customer") {
  const { cookie } = await signIn((await createUser(role)).email);
  request.headers = new Headers({ cookie });
}

async function rows() {
  const { rows } = await getPool().query(
    "select id, name, duration_minutes, active from service order by name",
  );
  return rows;
}

let existingId = "";

beforeEach(async () => {
  request.headers = new Headers();
  await getPool().query("delete from service");
  const { rows } = await getPool().query(
    "insert into service (name, duration_minutes, price_cents) values ('Existente', 30, 5000) returning id",
  );
  existingId = rows[0].id;
});
afterAll(() => getPool().end());

// Every action is called as anyone could call its public endpoint
const attempts = {
  create: () => createServiceAction(empty, form({ ...fields, name: "Novo" })),
  update: () => updateServiceAction(existingId, empty, form({ ...fields, name: "Alterado" })),
  deactivate: () => setServiceActiveAction(existingId, false),
};
const names = Object.keys(attempts) as (keyof typeof attempts)[];
const untouched = [{ name: "Existente", duration_minutes: 30, active: true }];

describe("access: every Server Action refuses whoever is not an admin, and writes nothing", () => {
  test.each(names)("%s without a session goes to the login", async (name) => {
    await expect(attempts[name]()).rejects.toThrow("redirect /equipe/entrar");
    expect(await rows()).toMatchObject(untouched);
  });

  test.each(["barber", "customer"] as const)("a %s is denied", async (role) => {
    await signInAs(role);
    for (const name of names) {
      await expect(attempts[name](), name).rejects.toThrow("forbidden");
    }
    expect(await rows()).toMatchObject(untouched);
  });
});

describe("the admin", () => {
  beforeEach(() => signInAs("admin"));

  test("R1: creates and goes back to the list", async () => {
    await expect(createServiceAction(empty, form(fields))).rejects.toThrow(
      "redirect /equipe/servicos",
    );
    expect((await rows()).map((row) => row.name)).toEqual(["Corte", "Existente"]);
  });

  test("invalid data come back with the typed text and the code of each error", async () => {
    const typed = { name: "  Corte  ", duration: "20", price: "19.90" };
    const state = await createServiceAction(empty, form(typed));
    expect(state).toEqual({
      values: typed,
      errors: { duration: "not_multiple_of_15", price: "invalid" },
    });
    expect(await rows()).toHaveLength(1);
  });

  test("R49: a repeated name comes back as an error of the name field", async () => {
    const state = await createServiceAction(empty, form({ ...fields, name: "EXISTENTE" }));
    expect(state.errors).toEqual({ name: "duplicate" });
    expect(state.values.name).toBe("EXISTENTE");
  });

  test("fields that are missing or not text count as empty", async () => {
    const data = new FormData();
    data.set("name", new File(["x"], "x.txt"));
    const state = await createServiceAction(empty, data);
    expect(state.errors).toEqual({ name: "required", duration: "required", price: "required" });
  });

  test("updates, and a repeated name of another service is an error", async () => {
    await expect(
      updateServiceAction(existingId, empty, form({ ...fields, name: "Alterado" })),
    ).rejects.toThrow("redirect /equipe/servicos");
    expect((await rows()).map((row) => row.name)).toEqual(["Alterado"]);

    await getPool().query(
      "insert into service (name, duration_minutes, price_cents) values ('Barba', 15, 100)",
    );
    const state = await updateServiceAction(existingId, empty, form({ ...fields, name: "barba" }));
    expect(state.errors).toEqual({ name: "duplicate" });
  });

  test("an unknown or malformed id is a 404, not a 500", async () => {
    for (const id of ["6f9619ff-8b86-d011-b42d-00c04fc964ff", "not-an-id"]) {
      await expect(updateServiceAction(id, empty, form(fields))).rejects.toThrow("not-found");
      await expect(setServiceActiveAction(id, false)).rejects.toThrow("not-found");
    }
  });

  test("R27 and R51: deactivates and reactivates, and the record stays", async () => {
    await expect(setServiceActiveAction(existingId, false)).rejects.toThrow(
      "redirect /equipe/servicos",
    );
    expect(await rows()).toMatchObject([{ id: existingId, active: false }]);
    await expect(setServiceActiveAction(existingId, true)).rejects.toThrow(
      "redirect /equipe/servicos",
    );
    expect(await rows()).toMatchObject([{ id: existingId, active: true }]);
  });

  test("only a real true turns a service on", async () => {
    await getPool().query("update service set active = false");
    // the argument travels through the client, so it may be anything
    await expect(setServiceActiveAction(existingId, "true" as unknown as boolean)).rejects.toThrow(
      "redirect",
    );
    expect(await rows()).toMatchObject([{ active: false }]);
  });
});
