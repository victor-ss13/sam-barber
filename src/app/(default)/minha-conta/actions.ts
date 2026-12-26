"use server";

// Public POST endpoints. Which account comes from the cookie, never from the arguments, and every
// input is checked again by src/server/customer/
import { redirect, RedirectType } from "next/navigation";
import { accessEnded, forgetAccessToken, readAccessToken } from "@/app/_auth/customer-access";
import { readVisit } from "@/app/_auth/visit";
import { locales, rootLocale } from "@/i18n/locales";
import { deleteAccount, updateName } from "@/server/customer/account";
import { secondsBetweenCodes } from "@/server/customer/codes";
import {
  changePhone,
  confirmEmail,
  requestEmailChange,
  requestPhoneChange,
  type Proof,
} from "@/server/customer/contacts";
import { getDb } from "@/server/db/client";
import { getEnv } from "@/server/env";
import { codeRefusal } from "../code-answer";
import { fieldErrors, type FieldErrors } from "../field-errors";

const { dict } = locales[rootLocale];
const { entry, account: text } = dict.customer;
const secret = () => getEnv().BETTER_AUTH_SECRET;

function done(what: keyof typeof text.done): never {
  redirect(`/minha-conta?feito=${what}`, RedirectType.replace);
}

export async function updateNameAction(input: {
  firstName: string;
  lastName: string;
}): Promise<{ errors: FieldErrors }> {
  const { firstName, lastName } = input ?? {};
  const fields = { firstName, lastName };
  const result = await updateName(getDb(), await readAccessToken(), fields, new Date());
  if (result.status === "no_access") accessEnded();
  if (result.status === "invalid") return { errors: fieldErrors(result.errors) };
  done("nome");
}

export type EmailCodeAnswer =
  | { status: "invalid" | "too_many" | "unavailable"; error: string }
  | { status: "wait"; error: string; seconds: number }
  | { status: "sent"; message: string; seconds: number };

export async function requestEmailChangeAction(email: unknown): Promise<EmailCodeAnswer> {
  const token = await readAccessToken();
  const result = await requestEmailChange(
    getDb(),
    secret(),
    token,
    email,
    new Date(),
    await readVisit(),
  );
  if (result.status === "no_access") accessEnded();
  if (result.status === "invalid") {
    return { status: "invalid", error: entry.emailErrors[result.error] };
  }
  if (result.status !== "sent") return codeRefusal(result);
  return { status: "sent", message: entry.message(result.code), seconds: secondsBetweenCodes };
}

export async function confirmEmailAction(email: unknown, code: unknown) {
  const token = await readAccessToken();
  const result = await confirmEmail(getDb(), secret(), token, { email, code }, new Date());
  if (result.status === "no_access") accessEnded();
  if (result.status === "wrong") return { error: entry.wrong };
  if (result.status === "taken") return { error: text.emailTaken };
  done("email");
}

export type PhoneCodeAnswer =
  | { status: "invalid" | "too_many" | "refused" | "unavailable"; error: string }
  | { status: "wait"; error: string; seconds: number }
  | { status: "sent"; newMessage: string; proofMessage: string; seconds: number };

export async function requestPhoneChangeAction(
  phone: unknown,
  proof: Proof,
): Promise<PhoneCodeAnswer> {
  const token = await readAccessToken();
  const input = { phone, proof };
  const result = await requestPhoneChange(
    getDb(),
    secret(),
    token,
    input,
    new Date(),
    await readVisit(),
  );
  switch (result.status) {
    case "no_access":
      accessEnded();
    case "invalid":
      return { status: "invalid", error: entry.phoneErrors[result.error] };
    case "same":
      return { status: "invalid", error: text.samePhone };
    case "no_email":
      return { status: "refused", error: text.wrongCodes };
    case "sent":
      return {
        status: "sent",
        newMessage: entry.message(result.newCode),
        proofMessage: entry.message(result.proofCode),
        seconds: secondsBetweenCodes,
      };
    default:
      return codeRefusal(result);
  }
}

export async function changePhoneAction(input: {
  phone: unknown;
  proof: unknown;
  newCode: unknown;
  proofCode: unknown;
}) {
  const { phone, proof, newCode, proofCode } = input ?? {};
  const token = await readAccessToken();
  const fields = { phone, proof, newCode, proofCode };
  const result = await changePhone(getDb(), secret(), token, fields, new Date());
  if (result.status === "no_access") accessEnded();
  if (result.status === "wrong") return { error: text.wrongCodes };
  if (result.status === "same") return { error: text.samePhone };
  if (result.status === "taken") return { error: text.phoneTaken };
  done("celular");
}

export async function deleteAccountAction(): Promise<void> {
  const result = await deleteAccount(getDb(), await readAccessToken(), new Date());
  if (result.status === "no_access") accessEnded();
  await forgetAccessToken();
  redirect("/entrar?excluida=1", RedirectType.replace);
}
