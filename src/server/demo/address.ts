// The network address that a request came from, as the limit of the demo counts it (R108). The
// input is the x-forwarded-for header, which Vercel overwrites with the address of the client
import { isIPv4, isIPv6 } from "node:net";

// Everyone without a readable address shares this one: never without a limit
const unknown = "unknown";
const longest = 200; // far more than an address, and what is huge is not read whole

export function countedAddress(header: string | null | undefined) {
  const first = (header ?? "").slice(0, longest).split(",")[0].trim();
  if (isIPv4(first)) return first;
  const ip = first.split("%")[0]; // the zone of a local address
  if (!isIPv6(ip)) return unknown;

  // The URL writes it in one way only, with hexadecimal groups and "::" for the zeros
  const [head, tail] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split("::");
  const before = head ? head.split(":") : [];
  const after = tail ? tail.split(":") : [];
  const zeros = Array<string>(8 - before.length - after.length).fill("0");
  const groups = [...before, ...zeros, ...after];

  // An IPv4 written as IPv6 is one address, not one of a huge block
  if (groups.slice(0, 6).join(":") === "0:0:0:0:0:ffff") {
    const [high, low] = groups.slice(6).map((group) => parseInt(group, 16));
    return [high >> 8, high & 255, low >> 8, low & 255].join(".");
  }
  // One person usually has a whole /64
  return groups.slice(0, 4).join(":");
}
