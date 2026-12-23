import { getDb } from "../db/client";
import { getEnv } from "../env";
import { createAuth, type Auth } from "./create-auth";

let auth: Auth | undefined;

export const hashPassword = async (password: string) =>
  (await getAuth().$context).password.hash(password);

// Created on first use: importing this file needs no environment variable
export function getAuth(): Auth {
  auth ??= createAuth({
    db: getDb(),
    secret: getEnv().BETTER_AUTH_SECRET,
    baseURL: getEnv().BETTER_AUTH_URL,
  });
  return auth;
}
