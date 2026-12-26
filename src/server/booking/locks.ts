// The order of the locks, the same for every transaction that takes more than one, so that two of
// them never wait for each other:
//   1. barber row          (booking, time off)
//   2. service row         (booking)
//   3. phones, ascending   (booking, account)
//   4. account row         (booking, account)
//   5. appointment rows, by ascending id
//   6. the row of the visitor of the demo (demo/limit.ts): always the last one
// The locks of the codes (src/server/customer/codes.ts) come before all of these.
import { sql } from "drizzle-orm";
import type { Reader } from "./offer";

// There is no row to lock for a phone, so the lock is on a number made from it. It lasts until the
// end of the transaction. It serializes R28, and whoever books with a phone against whoever creates,
// moves or deletes the account of that phone (R98)
export async function lockPhones(tx: Reader, ...phones: string[]) {
  for (const phone of [...new Set(phones)].sort()) {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`booking-phone:${phone}`}, 0))`,
    );
  }
}
