import { randomInt } from "node:crypto";

// Easy to dictate: no 0, O, 1, l or I
export const provisionalAlphabet = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const provisionalLength = 16;

// randomInt is the cryptographic generator and has no modulo bias
export const generateProvisionalPassword = () =>
  Array.from(
    { length: provisionalLength },
    () => provisionalAlphabet[randomInt(provisionalAlphabet.length)],
  ).join("");
