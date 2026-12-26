// The cookie of the customer who entered with a code. It only holds the random value of the access:
// the phone, the deadline and everything else is read from the database
import { cookies } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { accessMinutes } from "@/server/customer/access";

const name = "sam_barber_access";

export const readAccessToken = async () => (await cookies()).get(name)?.value;

export async function saveAccessToken(token: string) {
  (await cookies()).set(name, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: accessMinutes * 60,
    path: "/",
  });
}

export const forgetAccessToken = async () => void (await cookies()).delete(name);

// Every page and action of the access that finds none ends here. The address has no data
// A "function", so that TypeScript knows that nothing runs after the call
export function accessEnded(): never {
  redirect("/entrar?fim=1", RedirectType.replace);
}
