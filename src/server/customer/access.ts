// Who entered with a code: a phone without an account (R40, R95) or an account (R97). The browser
// only holds a random value: what it opens is always read here, from the database.
import { and, eq, gt } from "drizzle-orm";
import { hashLinkCode, isLinkCode, newLinkCode } from "../booking/link-code";
import type { Reader, Writer } from "../booking/offer";
import { customerAccess, customerAccount } from "../db/business-schema";
import { withoutDetails } from "../db/errors";

export const accessMinutes = 30; // without an account, from the check of the code
export const accountDays = 30; // R97, from the entry. Neither is renewed by use

// The same as the code of a link: 256 random bits, of which the database keeps a fast hash
export const hashToken = hashLinkCode;

export type Access =
  { kind: "phone"; phone: string } | { kind: "account"; accountId: string; phone: string };

export async function findAccess(db: Reader, token: unknown, now: Date): Promise<Access | null> {
  if (!isLinkCode(token)) return null;
  try {
    const [found] = await db
      .select({
        phone: customerAccess.phone,
        accountId: customerAccess.accountId,
        accountPhone: customerAccount.phone,
      })
      .from(customerAccess)
      .leftJoin(customerAccount, eq(customerAccount.id, customerAccess.accountId))
      .where(
        and(eq(customerAccess.tokenHash, hashToken(token)), gt(customerAccess.expiresAt, now)),
      );
    if (!found) return null;
    // The database guarantees that exactly one of the two is there
    return found.accountId
      ? { kind: "account", accountId: found.accountId, phone: found.accountPhone! }
      : { kind: "phone", phone: found.phone! };
  } catch (error) {
    throw withoutDetails(error);
  }
}

export type NewAccess = { token: string; maxAgeSeconds: number };

// Only after a code was checked, or in the place of an access that already exists
export async function startAccess(
  db: Writer,
  subject: { phone: string } | { accountId: string },
  now: Date,
): Promise<NewAccess> {
  const token = newLinkCode();
  const maxAgeSeconds = "accountId" in subject ? accountDays * 24 * 60 * 60 : accessMinutes * 60;
  await db.insert(customerAccess).values({
    ...subject,
    tokenHash: hashToken(token),
    createdAt: now,
    expiresAt: new Date(now.getTime() + maxAgeSeconds * 1000),
  });
  return { token, maxAgeSeconds };
}

// "Sair": the value of the cookie opens nothing anymore. The other devices stay (R97)
export async function endAccess(db: Writer, token: unknown): Promise<void> {
  if (!isLinkCode(token)) return;
  try {
    await db.delete(customerAccess).where(eq(customerAccess.tokenHash, hashToken(token)));
  } catch (error) {
    throw withoutDetails(error);
  }
}
