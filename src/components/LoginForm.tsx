"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ErrorMessage } from "@/components/ErrorMessage";
import type { Dictionary } from "@/i18n/pt";
import styles from "./LoginForm.module.scss";

type LoginFormProps = {
  labels: Dictionary["login"];
  errors: Dictionary["errors"];
};

export function LoginForm({ labels, errors }: LoginFormProps) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    const data = new FormData(event.currentTarget);

    // Over HTTP, not a server action: the attempt limit only applies to the auth route
    const response = await fetch("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: data.get("email"), password: data.get("password") }),
    }).catch(() => null);

    if (response?.ok) {
      router.replace("/equipe");
      // Drops pages rendered before the login from the router cache
      router.refresh();
      return;
    }

    setPending(false);
    if (response?.status === 401) return setError(labels.wrongCredentials);
    if (response?.status === 429) return setError(errors.too_many_requests);
    if (response?.status === 400) return setError(errors.invalid_input);
    const requestId = response?.headers.get("x-request-id");
    setError(requestId ? `${errors.unexpected} ${errors.code} ${requestId}` : errors.unexpected);
  }

  return (
    // method="post": without JavaScript the typed text must not go to the URL
    <form method="post" onSubmit={submit}>
      <noscript>
        <p>{labels.noScript}</p>
      </noscript>
      <ErrorMessage>{error}</ErrorMessage>
      <label className={styles.field}>
        {labels.email}
        <input name="email" type="email" autoComplete="username" required />
      </label>
      <label className={styles.field}>
        {labels.password}
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      <button type="submit" className="button" aria-disabled={pending}>
        {pending ? labels.pending : labels.submit}
      </button>
    </form>
  );
}
