"use server";

// Public POST endpoints. The contact and the code are untrusted: src/server/customer/ checks them
import { redirect, RedirectType } from "next/navigation";
import { saveAccessToken } from "@/app/_auth/customer-access";
import { readVisit } from "@/app/_auth/visit";
import type { Channel } from "@/components/EntryForm";
import { locales, rootLocale } from "@/i18n/locales";
import {
  requestCode,
  requestEmailCode,
  secondsBetweenCodes,
  verifyCode,
  verifyEmailCode,
} from "@/server/customer/codes";
import { getDb } from "@/server/db/client";
import { getEnv } from "@/server/env";
import { codeRefusal, type CodeAnswer } from "../code-answer";

export type { CodeAnswer };

const text = locales[rootLocale].dict.customer.entry;
// Anything that is not the e-mail is the phone, also what the browser made up
const byEmail = (channel: Channel) => channel === "email";

export async function requestCodeAction(channel: Channel, contact: unknown): Promise<CodeAnswer> {
  const now = new Date();
  const secret = getEnv().BETTER_AUTH_SECRET;
  const request = byEmail(channel) ? requestEmailCode : requestCode;
  const result = await request(getDb(), secret, contact, now, await readVisit());
  if (result.status === "invalid") {
    const errors = byEmail(channel) ? text.emailErrors : text.phoneErrors;
    return { status: "invalid", error: errors[result.error] };
  }
  if (result.status !== "sent") return codeRefusal(result);
  return { status: "sent", message: text.message(result.code), seconds: secondsBetweenCodes };
}

export async function verifyCodeAction(channel: Channel, contact: unknown, code: unknown) {
  const now = new Date();
  const secret = getEnv().BETTER_AUTH_SECRET;
  const result = byEmail(channel)
    ? await verifyEmailCode(getDb(), secret, { email: contact, code }, now)
    : await verifyCode(getDb(), secret, { phone: contact, code }, now);
  if (result.status === "wrong") return { error: text.wrong };
  if (result.status === "no_account") return { error: text.noAccount };
  await saveAccessToken(result.token, result.maxAgeSeconds);
  redirect("/meus-horarios", RedirectType.replace);
}
