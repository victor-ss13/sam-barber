// R108 and R111: how much each visitor of the demo does in a day. The database keeps only a value
// derived from the address with a secret key, never the address
import { createHmac } from "node:crypto";
import { lt, sql } from "drizzle-orm";
import { wallClock } from "../booking/calendar";
import type { Writer } from "../booking/offer";
import { visitorUsage, type UsageKind } from "../db/business-schema";
import { getEnv, isDemoMode } from "../env";
import { countedAddress } from "./address";

export const dailyLimits: Record<UsageKind, number> = { booking: 10, staff_booking: 20, code: 30 };

// Where a request came from: the header as it arrived
export type Visit = { forwardedFor: string | null };

// A key of its own. The day goes in, so that the value of yesterday does not tell who this is
export function visitorValue(forwardedFor: string | null, day: string) {
  const key = createHmac("sha256", getEnv().BETTER_AUTH_SECRET).update("demo-visitor").digest();
  return createHmac("sha256", key)
    .update(`${day}:${countedAddress(forwardedFor)}`)
    .digest("hex");
}

// false: the limit is full. It goes in the transaction of what it counts, so that what is undone
// is not counted, and it is the last lock of it (locks.ts). One statement, which only adds if it
// still fits: simultaneous requests cannot pass the limit together
export async function countVisit(tx: Writer, visit: Visit, kind: UsageKind, now: Date) {
  if (!isDemoMode()) return true;
  const day = wallClock(now).date; // the day of São Paulo
  const counted = await tx
    .insert(visitorUsage)
    .values({ visitor: visitorValue(visit.forwardedFor, day), kind, day, count: 1 })
    .onConflictDoUpdate({
      target: [visitorUsage.visitor, visitorUsage.kind, visitorUsage.day],
      set: { count: sql`${visitorUsage.count} + 1` },
      setWhere: lt(visitorUsage.count, dailyLimits[kind]),
    })
    .returning({ count: visitorUsage.count });
  return counted.length === 1;
}
