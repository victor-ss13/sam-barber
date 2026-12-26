// How a page knows that an access which no longer works was one of the demo, also after the
// cleaning erased its session: a cookie with the hash of the token of that session. It opens
// nothing, it only chooses where the person is sent
import { createHash } from "node:crypto";

export const visitCookie = "sam-demo-visit";

export const visitMarker = (token: string) => createHash("sha256").update(token).digest("hex");

export function wasDemoVisit(headers: Headers) {
  const cookies = (headers.get("cookie") ?? "").split(";").map((part) => {
    const at = part.indexOf("=");
    return [part.slice(0, at).trim(), part.slice(at + 1).trim()] as const;
  });
  const marker = cookies.find(([name]) => name === visitCookie)?.[1];
  // The cookie of the session of the library is "token.signature", encoded
  const signed = cookies.find(([name]) => name.endsWith("session_token"))?.[1];
  if (!marker || !signed) return false;
  const [token] = signed.replaceAll("%2E", ".").split(".");
  return visitMarker(token) === marker;
}
