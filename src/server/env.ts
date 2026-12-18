import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }),
});

export type Env = z.infer<typeof schema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (result.success) return result.data;

  // Names only: a value may be a secret
  const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
  throw new Error(`Missing or invalid environment variables: ${names.join(", ")}`);
}

let cached: Env | undefined;

// Read on first use, not on import, so the build needs no real secret
export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
