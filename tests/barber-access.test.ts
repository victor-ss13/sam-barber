import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import { requireRole } from "@/app/_auth/require-role";
import StaffPage from "@/app/(default)/equipe/page";
import {
  createServiceAction,
  setServiceActiveAction,
  updateServiceAction,
} from "@/app/(default)/equipe/servicos/actions";
import EditServicePage from "@/app/(default)/equipe/servicos/[id]/page";
import NewServicePage from "@/app/(default)/equipe/servicos/novo/page";
import ServicesPage from "@/app/(default)/equipe/servicos/page";
import { getAuth } from "@/server/auth";
import { createAdmin } from "@/server/auth/create-admin";
import { staffRoles } from "@/server/auth/roles";
import { getDb, getPool } from "@/server/db/client";
import {
  changeBarberEmail,
  createBarberAccess,
  newProvisionalPassword,
} from "@/server/staff/barber-access";
import { findBarber, setBarberActive, updateBarber } from "@/server/staff/barbers";
import { generateProvisionalPassword } from "@/server/staff/provisional-password";
import { createUser, password, post, signIn } from "./helpers";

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

const db = getDb();
const sql = (text: string, values: unknown[] = []) => getPool().query(text, values);
const hash = async (value: string) => (await getAuth().$context).password.hash(value);

// For the races: connections already open, and every request released into its transaction at
// the same moment. Without both, they run one after the other and prove nothing
async function racing(requests: number) {
  await Promise.all(Array.from({ length: requests }, () => sql("select pg_sleep(0.05)")));
  let waiting = requests;
  let release = () => {};
  const everyone = new Promise<void>((resolve) => (release = resolve));
  return async () => {
    if (--waiting === 0) release();
    await everyone;
    return "not-a-real-hash";
  };
}

const newPassword = "another-long-password";
const anEmail = () => `access-${randomUUID()}@example.test`;

async function count(from: string, values: unknown[] = []) {
  return (await sql(`select count(*)::int as total from ${from}`, values)).rows[0].total as number;
}

async function aBarber(name = `Barbeiro ${randomUUID()}`) {
  return (await sql("insert into barber (name) values ($1::text) returning id", [name])).rows[0]
    .id as string;
}

// A barber whose access the admin has just created
async function withAccess() {
  const id = await aBarber();
  const email = anEmail();
  const result = await createBarberAccess(db, hash, id, email);
  if (result.status !== "created") throw new Error(result.status);
  return { id, email, provisional: result.password };
}

const userOf = async (email: string) =>
  (await sql(`select id, role, must_change_password from "user" where email = $1`, [email]))
    .rows[0];
const sessionsOf = (email: string) =>
  count(`session s join "user" u on u.id = s.user_id where u.email = $1`, [email]);

const as = (cookie: string) => {
  request.headers = new Headers({ cookie });
};
const enter = () => requireRole(staffRoles, "/equipe");

const change = (cookie: string, currentPassword: string, next: string, extra: object = {}) =>
  post("/change-password", { currentPassword, newPassword: next, ...extra }, { cookie });

const cookieOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");

// Calls Better Auth without the allow list of the handler: what the library itself refuses
const library = (path: string, body: unknown, cookie: string) =>
  getAuth().handler(
    new Request(`http://localhost:3000/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        "x-forwarded-for": "198.19.0.1",
        cookie,
      },
      body: JSON.stringify(body),
    }),
  );

async function wipe() {
  await sql("delete from working_hours");
  await sql("delete from barber");
  await sql(`delete from "user"`);
}
beforeEach(() => {
  request.headers = new Headers();
});
afterAll(async () => {
  await wipe();
  await getPool().end();
});

describe("R54: creating the access", () => {
  test("R54: the provisional password signs in, and it is only stored as a hash", async () => {
    const { id, email, provisional } = await withAccess();

    expect(provisional).toMatch(/^[a-km-zA-HJ-NP-Z2-9]{16}$/);
    const { response } = await signIn(email, provisional);
    expect(response.status).toBe(200);
    expect(await userOf(email)).toMatchObject({ role: "barber", must_change_password: true });
    expect(await findBarber(db, id)).toMatchObject({ access: "provisional", email });

    // Same format of db:create-admin
    const { rows } = await sql(
      `select a.provider_id, a.account_id = u.id::text as own, a.password
       from account a join "user" u on u.id = a.user_id where u.email = $1`,
      [email],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ provider_id: "credential", own: true });
    expect(rows[0].password).not.toContain(provisional);
  });

  test("R54: passwords do not repeat and never use the confusing characters", () => {
    const many = Array.from({ length: 500 }, generateProvisionalPassword);
    expect(new Set(many).size).toBe(500);
    expect(many.join("")).not.toMatch(/[0O1lI]/);
  });

  test("R54: the e-mail is stored in lower case", async () => {
    const id = await aBarber();
    const email = anEmail();
    await createBarberAccess(db, hash, id, `  ${email.toUpperCase()}  `);
    expect(await userOf(email)).toBeDefined();
  });

  test.each(["", "   ", "not-an-email", undefined, 5])(
    "R54: %j is not an e-mail",
    async (email) => {
      const result = await createBarberAccess(db, hash, await aBarber(), email);
      expect(result.status).toBe("invalid");
    },
  );

  test.each(["admin", "customer", "barber"] as const)(
    "R54: the e-mail of a %s is refused, and that user stays as it was",
    async (role) => {
      const existing = await createUser(role);
      const before = await userOf(existing.email);
      const id = await aBarber();
      const totals = [await count('"user"'), await count("account")];

      const result = await createBarberAccess(db, hash, id, existing.email.toUpperCase());

      expect(result).toEqual({ status: "email_taken" });
      expect([await count('"user"'), await count("account")]).toEqual(totals);
      expect(await findBarber(db, id)).toMatchObject({ access: "none", email: null });
      expect(await userOf(existing.email)).toEqual(before);
    },
  );

  test("R54: two simultaneous requests for one barber create one access, no orphan", async () => {
    const id = await aBarber();
    const totals = [await count('"user"'), await count("account")];

    const together = await racing(4);

    const results = await Promise.all(
      [1, 2, 3, 4].map(() => createBarberAccess(db, together, id, anEmail())),
    );

    expect(results.map((r) => r.status).sort()).toEqual([
      "already_has_access",
      "already_has_access",
      "already_has_access",
      "created",
    ]);
    expect([await count('"user"'), await count("account")]).toEqual(totals.map((n) => n + 1));
  });

  test("R54: two barbers asking for one e-mail at the same time: one gets it", async () => {
    const ids = [await aBarber(), await aBarber()];
    const email = anEmail();
    const totals = [await count('"user"'), await count("account")];

    const together = await racing(2);

    const results = await Promise.all(ids.map((id) => createBarberAccess(db, together, id, email)));

    expect(results.map((r) => r.status).sort()).toEqual(["created", "email_taken"]);
    expect([await count('"user"'), await count("account")]).toEqual(totals.map((n) => n + 1));
  });

  test("R54: a failure in the middle leaves no user, credential or link", async () => {
    const id = await aBarber();
    const email = anEmail();
    const totals = [await count('"user"'), await count("account")];
    // The third write fails, after the user and the account were inserted
    await sql(`create function test_fail() returns trigger language plpgsql as
      $$ begin raise exception 'test'; end $$`);
    await sql(`create trigger test_fail before update on barber
      for each row execute function test_fail()`);
    try {
      await expect(createBarberAccess(db, hash, id, email)).rejects.toThrow("Database failure");
    } finally {
      await sql("drop trigger test_fail on barber");
      await sql("drop function test_fail");
    }
    expect([await count('"user"'), await count("account")]).toEqual(totals);
    expect(await findBarber(db, id)).toMatchObject({ access: "none" });
  });

  test("R54: unknown barber, and barber without access", async () => {
    const missing = randomUUID();
    expect((await createBarberAccess(db, hash, missing, anEmail())).status).toBe("not_found");
    expect((await newProvisionalPassword(db, hash, "abc")).status).toBe("not_found");
    const id = await aBarber();
    expect((await newProvisionalPassword(db, hash, id)).status).toBe("no_access");
    expect((await changeBarberEmail(db, id, anEmail())).status).toBe("no_access");
  });
});

describe("R54: the provisional password", () => {
  const internal = () => {
    const id = randomUUID();
    const empty = { values: { name: "", duration: "", price: "" }, errors: {} };
    const data = new FormData();
    return {
      "/equipe": () => StaffPage({ searchParams: Promise.resolve({}) }),
      "/equipe/servicos": () => ServicesPage(),
      "/equipe/servicos/novo": () => NewServicePage(),
      "/equipe/servicos/[id]": () => EditServicePage({ params: Promise.resolve({ id }) }),
      createServiceAction: () => createServiceAction(empty, data),
      updateServiceAction: () => updateServiceAction(id, empty, data),
      setServiceActiveAction: () => setServiceActiveAction(id, false),
    };
  };

  test("R54: every internal page and action leads to the change of password", async () => {
    const { email, provisional } = await withAccess();
    as((await signIn(email, provisional)).cookie);

    for (const [name, call] of Object.entries(internal())) {
      await expect(call(), name).rejects.toThrow("redirect /equipe/senha");
    }
    // Only the change of password itself lets it in
    await expect(
      requireRole(staffRoles, "/equipe/senha", { duringPasswordChange: true }),
    ).resolves.toMatchObject({ role: "barber" });
    await expect(
      requireRole(["admin"], "/equipe/senha", { duringPasswordChange: true }),
    ).rejects.toThrow("forbidden");
  });

  test("R54: after the change the provisional one is dead and the other sessions end", async () => {
    const { email, provisional } = await withAccess();
    const other = (await signIn(email, provisional)).cookie;
    const current = (await signIn(email, provisional)).cookie;
    expect(await sessionsOf(email)).toBe(2);

    // Asking to keep the other sessions does not keep them
    const response = await change(current, provisional, newPassword, {
      revokeOtherSessions: false,
    });

    expect(response.status).toBe(200);
    expect(await sessionsOf(email)).toBe(1);
    as(cookieOf(response));
    await expect(enter()).resolves.toMatchObject({ status: "granted", role: "barber" });
    as(other);
    await expect(enter()).rejects.toThrow("redirect /equipe/entrar");
    expect((await signIn(email, provisional)).response.status).toBe(401);
    expect((await signIn(email, newPassword)).response.status).toBe(200);
    expect(await userOf(email)).toMatchObject({ must_change_password: false });
  });

  test("R54: a new password needs 12 characters and must differ from the current", async () => {
    const { email, provisional } = await withAccess();
    const { cookie } = await signIn(email, provisional);
    const reason = async (current: string, next: string) =>
      (await (await change(cookie, current, next)).json()).error.code;

    expect(await reason(provisional, "a".repeat(11))).toBe("password_too_short");
    expect(await reason(provisional, provisional)).toBe("password_unchanged");
    expect(await reason("not-the-password", newPassword)).toBe("wrong_password");
    expect(await userOf(email)).toMatchObject({ must_change_password: true });
    expect((await change(cookie, provisional, "a".repeat(12))).status).toBe(200);
  });

  test("R54: guessing the current password is blocked on the fourth attempt", async () => {
    const user = await createUser("admin");
    const { cookie } = await signIn(user.email);
    const statuses = [];
    for (let i = 0; i < 4; i++) {
      const response = await post(
        "/change-password",
        { currentPassword: `guess-number-${i}`, newPassword },
        { cookie, ip: "198.51.100.44" },
      );
      statuses.push(response.status);
    }
    expect(statuses).toEqual([400, 400, 400, 429]);
  });

  test("R54: an older password shorter than 12 still signs in, and can be changed", async () => {
    const user = await createUser("admin", { password: "eight888" });
    const { response, cookie } = await signIn(user.email, "eight888");
    expect(response.status).toBe(200);
    expect((await change(cookie, "eight888", newPassword)).status).toBe(200);
  });

  test("R54: db:create-admin asks for 12 characters", async () => {
    const source = { ADMIN_EMAIL: anEmail(), ADMIN_PASSWORD: "a".repeat(11) };
    await expect(createAdmin(getAuth(), source)).rejects.toThrow("ADMIN_PASSWORD");
    expect(await createAdmin(getAuth(), { ...source, ADMIN_PASSWORD: "a".repeat(12) })).toBe(
      "created",
    );
  });

  test("R54: the admin, after changing, keeps one session", async () => {
    const user = await createUser("admin");
    await signIn(user.email);
    const { cookie } = await signIn(user.email);
    expect((await change(cookie, password, newPassword)).status).toBe(200);
    expect(await sessionsOf(user.email)).toBe(1);
  });

  test("R44: a customer, and a visitor, cannot change a password", async () => {
    const user = await createUser("customer");
    const { cookie } = await signIn(user.email);
    expect((await change(cookie, password, newPassword)).status).toBe(403);
    expect((await change("", password, newPassword)).status).toBe(401);
    expect((await signIn(user.email)).response.status).toBe(200);
  });

  test("R54: a new provisional password ends the sessions and forces the change", async () => {
    const { id, email, provisional } = await withAccess();
    const { cookie } = await signIn(email, provisional);
    const changed = cookieOf(await change(cookie, provisional, newPassword));

    const result = await newProvisionalPassword(db, hash, id);
    if (result.status !== "generated") throw new Error(result.status);

    expect(await sessionsOf(email)).toBe(0);
    as(changed);
    await expect(enter()).rejects.toThrow("redirect /equipe/entrar");
    expect((await signIn(email, newPassword)).response.status).toBe(401);
    as((await signIn(email, result.password)).cookie);
    await expect(enter()).rejects.toThrow("redirect /equipe/senha");
  });

  test("R54: correcting the e-mail ends the sessions", async () => {
    const { id, email, provisional } = await withAccess();
    await signIn(email, provisional);
    const corrected = anEmail();

    expect((await changeBarberEmail(db, id, corrected)).status).toBe("updated");

    expect(await sessionsOf(corrected)).toBe(0);
    expect((await signIn(email, provisional)).response.status).toBe(401);
    expect((await signIn(corrected, provisional)).response.status).toBe(200);
  });

  test("R54: correcting to the e-mail of another user is refused and ends nothing", async () => {
    const { id, email, provisional } = await withAccess();
    await signIn(email, provisional);
    const admin = await createUser("admin");

    expect(await changeBarberEmail(db, id, admin.email)).toEqual({ status: "email_taken" });

    expect(await sessionsOf(email)).toBe(1);
    expect(await findBarber(db, id)).toMatchObject({ email });
  });

  test("renaming the barber renames the user", async () => {
    const { id, email } = await withAccess();
    const hours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, periods: [] }));
    await updateBarber(db, id, { name: "Nome corrigido", hours });
    expect(await count(`"user" where email = $1 and name = 'Nome corrigido'`, [email])).toBe(1);
  });
});

describe("the entrance", () => {
  test("R55: a deactivated barber is refused at once, and returns with the same password", async () => {
    const { id, email, provisional } = await withAccess();
    const { cookie } = await signIn(email, provisional);
    const session = cookieOf(await change(cookie, provisional, newPassword));
    as(session);
    await expect(enter()).resolves.toMatchObject({ status: "granted" });

    await setBarberActive(db, id, false);

    expect(await sessionsOf(email)).toBe(0);
    await expect(enter()).rejects.toThrow("redirect /equipe/entrar");
    const refused = await signIn(email, newPassword);
    expect(refused.response.status).toBe(401);
    expect(await sessionsOf(email)).toBe(0);

    await setBarberActive(db, id, true);
    as((await signIn(email, newPassword)).cookie);
    await expect(enter()).resolves.toMatchObject({ status: "granted" });
  });

  test("R55: the record is read on every request, even with the session still there", async () => {
    const barber = await createUser("barber");
    const { cookie } = await signIn(barber.email);
    as(cookie);
    // Without setBarberActive, which would delete the session
    await sql("update barber set active = false where id = $1", [barber.barberId]);
    await expect(enter()).rejects.toThrow("forbidden");
    expect((await change(cookie, password, newPassword)).status).toBe(403);
  });

  test("a user with role barber and no barber record is denied", async () => {
    const barber = await createUser("barber");
    const { cookie } = await signIn(barber.email);
    as(cookie);
    await sql("delete from barber where id = $1", [barber.barberId]);

    await expect(enter()).rejects.toThrow("forbidden");
    expect((await signIn(barber.email)).response.status).toBe(401);
  });
});

describe("R54: no public route changes mustChangePassword or role", () => {
  const attempts: [string, unknown][] = [
    ["/update-user", { mustChangePassword: false }],
    ["/update-user", { role: "admin" }],
    ["/update-user", { name: "x", mustChangePassword: false, role: "admin" }],
    ["/update-session", { mustChangePassword: false, role: "admin" }],
    ["/change-email", { newEmail: "other@example.test" }],
    ["/set-password", { newPassword }],
    ["/verify-password", { password }],
    ["/delete-user", {}],
    ["/unlink-account", { providerId: "credential" }],
    ["/revoke-sessions", {}],
    ["/list-sessions", {}],
    ["/get-session", {}],
    ["/reset-password", { newPassword, token: "x" }],
    ["/sign-up/email", { name: "x", email: "x@example.test", password, role: "admin" }],
  ];

  test("R54: through our handler and through the library itself", async () => {
    const { email, provisional } = await withAccess();
    const { cookie } = await signIn(email, provisional);
    const before = await userOf(email);

    for (const [path, body] of attempts) {
      expect((await post(path, body, { cookie })).status, path).toBe(404);
      await library(path, body, cookie);
      expect(await userOf(email), path).toEqual(before);
    }
    // Extra fields in the one open route that changes the user
    await change(cookie, provisional, provisional, { mustChangePassword: false, role: "admin" });
    expect(await userOf(email)).toEqual(before);
  });
});

test("R54: the password, the e-mail and the name do not reach the log", async () => {
  const lines: string[] = [];
  const spies = (["log", "warn", "error", "info", "debug"] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation((...args) => {
      lines.push(args.map((arg) => String(arg instanceof Error ? arg.stack : arg)).join(" "));
    }),
  );
  const name = `Nome Secreto ${randomUUID()}`;
  const email = anEmail();
  const secrets: string[] = [name, email, newPassword, "guess-that-is-wrong"];
  try {
    const id = await aBarber(name);
    const result = await createBarberAccess(db, hash, id, email);
    if (result.status !== "created") throw new Error(result.status);
    secrets.push(result.password);
    await createBarberAccess(db, hash, await aBarber(), email); // e-mail taken
    await signIn(email, "guess-that-is-wrong");
    const { cookie } = await signIn(email, result.password);
    as(cookie);
    await enter().catch(() => {});
    await change(cookie, "guess-that-is-wrong", newPassword);
    await change(cookie, result.password, newPassword);
    await setBarberActive(db, id, false);
    await signIn(email, newPassword);

    // An unexpected database failure must not carry the parameters of the query
    await sql(`create function test_fail() returns trigger language plpgsql as
      $$ begin raise exception 'test'; end $$`);
    await sql(`create trigger test_fail before insert on "user"
      for each row execute function test_fail()`);
    try {
      const error = await createBarberAccess(db, hash, await aBarber(), email.replace("a", "b"))
        .then(() => null)
        .catch((caught: Error) => caught);
      lines.push(`${error?.message} ${error?.stack} ${String(error?.cause ?? "")}`);
    } finally {
      await sql(`drop trigger test_fail on "user"`);
      await sql("drop function test_fail");
    }
  } finally {
    spies.forEach((spy) => spy.mockRestore());
  }

  expect(lines.length).toBeGreaterThan(3);
  const output = lines.join("\n");
  // Booleans, so that a failure does not print the secret either
  expect(secrets.map((secret) => output.includes(secret))).toEqual(secrets.map(() => false));
});
