"use server";

// Public POST endpoints. The phone and the code are untrusted: src/server/customer/ checks them
import { redirect, RedirectType } from "next/navigation";
import { saveAccessToken } from "@/app/_auth/customer-access";
import { locales, rootLocale } from "@/i18n/locales";
import { requestCode, secondsBetweenCodes, verifyCode } from "@/server/customer/codes";
import { getDb } from "@/server/db/client";
import { getEnv } from "@/server/env";

const text = locales[rootLocale].dict.customer.entry;

export type CodeAnswer =
  | { status: "invalid" | "too_many"; error: string }
  | { status: "wait"; error: string; seconds: number }
  // R45: the simulated message, only here
  | { status: "sent"; message: string; seconds: number };

export async function requestCodeAction(phone: unknown): Promise<CodeAnswer> {
  const now = new Date();
  const result = await requestCode(getDb(), getEnv().BETTER_AUTH_SECRET, phone, now);
  if (result.status === "invalid") {
    return { status: "invalid", error: text.phoneErrors[result.error] };
  }
  if (result.status === "too_many") return { status: "too_many", error: text.tooMany };
  if (result.status === "wait") {
    const { seconds } = result;
    return { status: "wait", error: text.wait(seconds), seconds };
  }
  return { status: "sent", message: text.message(result.code), seconds: secondsBetweenCodes };
}

export async function verifyCodeAction(phone: unknown, code: unknown) {
  const now = new Date();
  const secret = getEnv().BETTER_AUTH_SECRET;
  const result = await verifyCode(getDb(), secret, { phone, code }, now);
  if (result.status === "wrong") return { error: text.wrong };
  await saveAccessToken(result.token);
  redirect("/meus-horarios", RedirectType.replace);
}
