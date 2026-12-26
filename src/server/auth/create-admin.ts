import { z } from "zod";
import type { Auth } from "./create-auth";
import { minPasswordLength } from "./password-rules";

const input = z.object({
  ADMIN_EMAIL: z.email(),
  ADMIN_PASSWORD: z.string().min(minPasswordLength).max(128),
});

export async function createAdmin(auth: Auth, source: Record<string, string | undefined>) {
  const result = input.safeParse(source);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
    throw new Error(`Missing or invalid environment variables: ${names.join(", ")}`);
  }

  const email = result.data.ADMIN_EMAIL.toLowerCase();
  const context = await auth.$context;
  const found = await context.internalAdapter.findUserByEmail(email, { includeAccounts: true });

  if (found && (found.user as { role?: string }).role !== "admin") {
    throw new Error("This e-mail belongs to a user that is not an admin: nothing was changed.");
  }
  // R106: never a password for a user of the demo
  if ((found?.user as { demo?: boolean } | undefined)?.demo) {
    throw new Error("This e-mail belongs to a user of the demo: nothing was changed.");
  }
  if (found?.accounts.some((account) => account.providerId === "credential")) return "exists";

  // A previous run may have stopped between the two inserts: the user is then reused
  const user =
    found?.user ??
    (await context.internalAdapter.createUser(
      { email, name: "Admin", emailVerified: true, role: "admin" },
      { method: "admin" },
    ));
  await context.internalAdapter.linkAccount({
    userId: user.id,
    providerId: "credential",
    accountId: user.id,
    password: await context.password.hash(result.data.ADMIN_PASSWORD),
  });
  return "created";
}
