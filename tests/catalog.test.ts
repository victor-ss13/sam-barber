import { afterAll, beforeEach, describe, expect, test } from "vitest";
import {
  createService,
  findService,
  listServices,
  maxNameLength,
  setServiceActive,
  updateService,
  type Database,
  type ServiceInput,
} from "@/server/catalog/services";
import { getDb, getPool } from "@/server/db/client";

const db = getDb();

const input = (overrides: Partial<ServiceInput> = {}): ServiceInput => ({
  name: "Corte",
  duration: "30",
  price: "50,00",
  ...overrides,
});

async function created(overrides: Partial<ServiceInput> = {}) {
  const result = await createService(db, input(overrides));
  if (result.status !== "created") throw new Error(`not created: ${JSON.stringify(result)}`);
  return result.service;
}

beforeEach(async () => {
  await getPool().query("delete from service");
});
afterAll(() => getPool().end());

test("R1: creates a service with duration and price, and lists it", async () => {
  const result = await createService(db, input({ name: "Barba", duration: "45", price: "19,90" }));
  expect(result.status).toBe("created");

  const list = await listServices(db);
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({
    name: "Barba",
    durationMinutes: 45,
    priceCents: 1990,
    active: true,
  });
});

test("R1: the list is alphabetical (accents in their place) and has active and deactivated", async () => {
  await created({ name: "Sobrancelha" });
  await created({ name: "Ação" });
  await created({ name: "barba" });
  const old = await created({ name: "Corte" });
  await setServiceActive(db, old.id, false);

  const list = await listServices(db);
  expect(list.map((item) => item.name)).toEqual(["Ação", "barba", "Corte", "Sobrancelha"]);
  expect(list.map((item) => item.active)).toEqual([true, true, false, true]);
});

describe("R49: the name is unique", () => {
  test("another case and spaces on the ends are the same name", async () => {
    await created({ name: "Corte" });
    for (const name of ["corte", "CORTE", "  Corte  ", "\tcOrTe\n"]) {
      expect((await createService(db, input({ name }))).status, name).toBe("duplicate_name");
    }
    expect(await listServices(db)).toHaveLength(1);
  });

  test("accents: 'Ação' and 'AÇÃO' are the same name", async () => {
    await created({ name: "Ação" });
    expect((await createService(db, input({ name: "AÇÃO" }))).status).toBe("duplicate_name");
    // typed with combining accents (NFD), it is still the same name
    expect((await createService(db, input({ name: "Ac\u0327a\u0303o" }))).status).toBe(
      "duplicate_name",
    );
    // without the accents it is another name
    expect((await createService(db, input({ name: "Acao" }))).status).toBe("created");
  });

  test("a deactivated service still holds its name", async () => {
    const old = await created({ name: "Corte" });
    await setServiceActive(db, old.id, false);
    expect((await createService(db, input({ name: " CORTE " }))).status).toBe("duplicate_name");
  });

  test("two simultaneous creations with the same name: only one passes", async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        createService(db, input({ name: index % 2 ? "Corte" : "  corte " })),
      ),
    );
    expect(results.filter((result) => result.status === "created")).toHaveLength(1);
    expect(results.filter((result) => result.status === "duplicate_name")).toHaveLength(7);
    expect(await listServices(db)).toHaveLength(1);
  });
});

test("R50: the duration must be a positive multiple of 15", async () => {
  for (const duration of ["0", "20", "-15", "7", "15.5", "abc", "", "1e2"]) {
    const result = await createService(db, input({ duration }));
    expect(result.status, duration).toBe("invalid");
  }
  expect((await createService(db, input({ duration: "0" }))) as unknown).toMatchObject({
    errors: { duration: "not_positive" },
  });
  expect((await createService(db, input({ duration: "20" }))) as unknown).toMatchObject({
    errors: { duration: "not_multiple_of_15" },
  });
  expect((await createService(db, input({ duration: "99999999999" }))) as unknown).toMatchObject({
    errors: { duration: "too_large" },
  });
  expect(await listServices(db)).toHaveLength(0);

  expect((await createService(db, input({ name: "Quinze", duration: "15" }))).status).toBe(
    "created",
  );
  expect(
    (await createService(db, input({ name: "Quarenta e cinco", duration: "45" }))).status,
  ).toBe("created");
});

test("R56: a service lasts at most 8 hours, in the server and in the database", async () => {
  expect((await createService(db, input({ name: "Limite", duration: "480" }))).status).toBe(
    "created",
  );
  expect(await createService(db, input({ name: "Passou", duration: "495" }))).toEqual({
    status: "invalid",
    errors: { duration: "too_large" },
  });
  await expect(
    getPool().query(
      "insert into service (name, duration_minutes, price_cents) values ('Direto', 495, 0)",
    ),
  ).rejects.toMatchObject({ code: "23514", constraint: "service_duration_check" });
});

test("R1: invalid fields come back together, with the code of each", async () => {
  const result = await createService(db, { name: "   ", duration: "x", price: "-1" });
  expect(result).toEqual({
    status: "invalid",
    errors: { name: "required", duration: "not_number", price: "invalid" },
  });
});

describe("technical limit of the name", () => {
  test("200 characters pass, 201 are invalid data", async () => {
    expect((await createService(db, input({ name: "a".repeat(maxNameLength) }))).status).toBe(
      "created",
    );
    expect(await createService(db, input({ name: "b".repeat(maxNameLength + 1) }))).toEqual({
      status: "invalid",
      errors: { name: "too_long" },
    });
  });

  test("it counts characters, not bytes", async () => {
    expect((await createService(db, input({ name: "ç".repeat(maxNameLength) }))).status).toBe(
      "created",
    );
  });

  test("control characters inside the name are refused", async () => {
    for (const name of ["Cor\u0000te", "Cor\nte", "Cor\tte"]) {
      expect(await createService(db, input({ name }))).toEqual({
        status: "invalid",
        errors: { name: "control_chars" },
      });
    }
  });
});

test("R1: values that are not text are invalid data, not an exception", async () => {
  const bad = { name: null, duration: undefined, price: 5 } as unknown as ServiceInput;
  expect(await createService(db, bad)).toEqual({
    status: "invalid",
    errors: { name: "required", duration: "required", price: "required" },
  });
});

describe("the database refuses by itself (SQL direct, without the rules above)", () => {
  const insert = (name: string, minutes: number, cents: number) =>
    getPool().query(
      "insert into service (name, duration_minutes, price_cents) values ($1::text, $2::int, $3::int)",
      [name, minutes, cents],
    );

  test("invalid duration", async () => {
    for (const minutes of [0, 20, -15, 7]) {
      await expect(insert(`d${minutes}`, minutes, 100)).rejects.toMatchObject({
        code: "23514",
        constraint: "service_duration_check",
      });
    }
    await expect(insert("ok", 45, 100)).resolves.toBeDefined();
  });

  test("negative price", async () => {
    await expect(insert("p", 30, -1)).rejects.toMatchObject({
      code: "23514",
      constraint: "service_price_check",
    });
    await expect(insert("free", 30, 0)).resolves.toBeDefined();
  });

  test("repeated name, in another case, even with accents", async () => {
    await insert("Corte", 30, 100);
    await expect(insert("CORTE", 30, 100)).rejects.toMatchObject({
      code: "23505",
      constraint: "service_name_unique",
    });
    await insert("Ação", 30, 100);
    await expect(insert("AÇÃO", 30, 100)).rejects.toMatchObject({ code: "23505" });
  });

  test("name empty or with spaces, tabs or line breaks on the ends", async () => {
    for (const name of ["", " Corte", "Corte ", "\tCorte", "Corte\n"]) {
      await expect(insert(name, 30, 100), JSON.stringify(name)).rejects.toMatchObject({
        code: "23514",
        constraint: "service_name_trimmed_check",
      });
    }
  });
});

test("a CHECK of the database that the validation let through is invalid data, not a 500", async () => {
  // A database whose insert and update fail as Postgres does when a CHECK refuses the row
  const refusing = (constraint: string, code = "23514") => {
    const failure = () =>
      Promise.reject(
        new Error("failed query", { cause: Object.assign(new Error("x"), { code, constraint }) }),
      );
    const chain = {
      values: () => ({ returning: failure }),
      set: () => ({ where: () => ({ returning: failure }) }),
    };
    return { insert: () => chain, update: () => chain } as unknown as Database;
  };
  const id = "6f9619ff-8b86-d011-b42d-00c04fc964ff";

  expect(await createService(refusing("service_price_check"), input())).toEqual({
    status: "invalid",
    errors: { price: "rejected" },
  });
  expect(await createService(refusing("service_duration_check"), input())).toEqual({
    status: "invalid",
    errors: { duration: "rejected" },
  });
  expect(await updateService(refusing("service_name_trimmed_check"), id, input())).toEqual({
    status: "invalid",
    errors: { name: "rejected" },
  });
  // what is not a known refusal stays an exception
  await expect(createService(refusing("other_check"), input())).rejects.toThrow();
  await expect(createService(refusing("service_pkey", "23505"), input())).rejects.toThrow();
});

test("R27 and R51: deactivating and reactivating keep the record", async () => {
  const item = await created({ name: "Corte" });

  const off = await setServiceActive(db, item.id, false);
  expect(off).toMatchObject({ status: "updated", service: { id: item.id, active: false } });
  expect(await listServices(db)).toHaveLength(1);
  expect((await findService(db, item.id))?.active).toBe(false);

  const on = await setServiceActive(db, item.id, true);
  expect(on).toMatchObject({ status: "updated", service: { id: item.id, active: true } });
  expect((await listServices(db)).map((row) => row.id)).toEqual([item.id]);
  // same data and same creation date: nothing was recreated
  expect((await findService(db, item.id))?.createdAt).toEqual(item.createdAt);
});

test("R51: the module has no way to delete a service", async () => {
  const catalog = await import("@/server/catalog/services");
  expect(Object.keys(catalog).filter((name) => /delete|remove|destroy/i.test(name))).toEqual([]);
});

describe("editing", () => {
  test("changes the data", async () => {
    const item = await created({ name: "Corte", duration: "30", price: "50" });
    const result = await updateService(
      db,
      item.id,
      input({ name: "Corte social", duration: "45", price: "1.250,90" }),
    );
    expect(result).toMatchObject({
      status: "updated",
      service: { id: item.id, name: "Corte social", durationMinutes: 45, priceCents: 125090 },
    });
    expect(await listServices(db)).toHaveLength(1);
  });

  test("refuses the name of another service, in any case", async () => {
    await created({ name: "Barba" });
    const item = await created({ name: "Corte" });
    expect((await updateService(db, item.id, input({ name: "BARBA" }))).status).toBe(
      "duplicate_name",
    );
    expect((await findService(db, item.id))?.name).toBe("Corte");
  });

  test("accepts keeping its own name, even if only the case changes", async () => {
    const item = await created({ name: "Corte" });
    expect((await updateService(db, item.id, input({ name: "Corte", price: "60" }))).status).toBe(
      "updated",
    );
    expect((await updateService(db, item.id, input({ name: "CORTE" }))).status).toBe("updated");
    expect((await findService(db, item.id))?.name).toBe("CORTE");
  });

  test("invalid data change nothing", async () => {
    const item = await created({ name: "Corte" });
    expect((await updateService(db, item.id, input({ duration: "20" }))).status).toBe("invalid");
    expect((await findService(db, item.id))?.durationMinutes).toBe(30);
  });

  test("editing does not change whether it is active", async () => {
    const item = await created({ name: "Corte" });
    await setServiceActive(db, item.id, false);
    await updateService(db, item.id, input({ name: "Corte novo" }));
    expect((await findService(db, item.id))?.active).toBe(false);
  });
});

describe("not found", () => {
  const missing = "6f9619ff-8b86-d011-b42d-00c04fc964ff";

  test("unknown id", async () => {
    expect(await findService(db, missing)).toBeNull();
    expect((await updateService(db, missing, input())).status).toBe("not_found");
    expect((await setServiceActive(db, missing, false)).status).toBe("not_found");
  });

  test("malformed id is not found, never an error", async () => {
    for (const id of ["abc", "", "1", "' or 1=1 --", "6f9619ff-8b86-d011-b42d-00c04fc964fg"]) {
      expect(await findService(db, id), id).toBeNull();
      expect((await updateService(db, id, input())).status, id).toBe("not_found");
      expect((await setServiceActive(db, id, true)).status, id).toBe("not_found");
    }
  });
});
