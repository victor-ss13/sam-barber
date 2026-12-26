// The cursor of the paged lists: "<microseconds since 1970>.<id>" of the last item shown. Not a
// Date, which only goes down to the millisecond: the comparison would repeat or skip items
import { sql, type AnyColumn } from "drizzle-orm";

// 16 digits always fit a timestamp
const format = /^(\d{1,16})\.([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;
export const microsOf = (column: AnyColumn) =>
  sql<string>`(extract(epoch from ${column}) * 1000000)::bigint::text`;

// It comes from the address bar: anything malformed is the first page
const read = (after: unknown) => (typeof after === "string" ? format.exec(after) : null);
// For the screen: a page that is not the first one says other words when it is empty
export const isCursor = (after: unknown) => read(after) !== null;

// The rows after the cursor in a list ordered by (instant, id), from the newest down or, with
// "ascending", from the oldest up. Instead of an offset: what arrives in the meantime moves nothing
export function pastCursor(
  instantColumn: AnyColumn,
  idColumn: AnyColumn,
  after: unknown,
  ascending = false,
) {
  const cursor = read(after);
  if (!cursor) return undefined;
  const instant = sql`timestamptz 'epoch' + ${cursor[1]}::bigint * interval '1 microsecond'`;
  const row = sql`(${instantColumn}, ${idColumn})`;
  const last = sql`(${instant}, ${cursor[2]}::uuid)`;
  return ascending ? sql`${row} > ${last}` : sql`${row} < ${last}`;
}
