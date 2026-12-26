// The access of a customer without an account (R40, R95). The browser only holds a random value:
// which phone it opens is always read here, from the database.
import { and, eq, gt } from "drizzle-orm";
import { hashLinkCode, isLinkCode } from "../booking/link-code";
import type { Database } from "../booking/offer";
import { customerAccess } from "../db/business-schema";
import { withoutDetails } from "../db/errors";

export const accessMinutes = 30; // from the check of the code, without renewal

// The same as the code of a link: 256 random bits, of which the database keeps a fast hash
export const hashToken = hashLinkCode;

export async function findAccess(
  db: Database,
  token: unknown,
  now: Date,
): Promise<{ phone: string } | null> {
  if (!isLinkCode(token)) return null;
  try {
    const [found] = await db
      .select({ phone: customerAccess.phone })
      .from(customerAccess)
      .where(
        and(eq(customerAccess.tokenHash, hashToken(token)), gt(customerAccess.expiresAt, now)),
      );
    return found ?? null;
  } catch (error) {
    throw withoutDetails(error);
  }
}

// "Sair": the value of the cookie opens nothing anymore
export async function endAccess(db: Database, token: unknown): Promise<void> {
  if (!isLinkCode(token)) return;
  try {
    await db.delete(customerAccess).where(eq(customerAccess.tokenHash, hashToken(token)));
  } catch (error) {
    throw withoutDetails(error);
  }
}
