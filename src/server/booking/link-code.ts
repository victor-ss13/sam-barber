// The secret code in the link of an appointment. It is also the idempotency key of the booking
// (R64): it is made when the form is shown, so a repeated submission brings the same code.
import { createHash, randomBytes } from "node:crypto";

export const newLinkCode = () => randomBytes(32).toString("base64url");

// 32 bytes in base64url are always 43 characters
export const isLinkCode = (code: unknown): code is string =>
  typeof code === "string" && /^[A-Za-z0-9_-]{43}$/.test(code);

// The database only keeps this. A fast hash is enough here, unlike for a password: nobody can
// guess 256 random bits
export const hashLinkCode = (code: string) => createHash("sha256").update(code).digest("hex");
