"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ErrorMessage } from "@/components/ErrorMessage";
import { Field } from "@/components/Field";
import type { Dictionary } from "@/i18n/pt";

type PasswordFormProps = {
  labels: Dictionary["password"]["form"];
  errors: Dictionary["errors"];
};

type Errors = { current?: string; next?: string; form?: string };

export function PasswordForm({ labels, errors }: PasswordFormProps) {
  const router = useRouter();
  const [failure, setFailure] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [failure]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const currentPassword = String(data.get("currentPassword"));
    const newPassword = String(data.get("newPassword"));
    if (!currentPassword) return setFailure({ current: labels.currentRequired });
    if (newPassword.length < 12) return setFailure({ next: errors.password_too_short });
    setPending(true);
    setFailure({});

    // Over HTTP, like the sign-in: the attempt limit only applies to the auth route
    const response = await fetch("/api/auth/change-password", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ currentPassword, newPassword }),
    }).catch(() => null);

    if (response?.ok) {
      router.replace("/equipe");
      router.refresh();
      return;
    }

    setPending(false);
    const body = await response?.json().catch(() => null);
    const code = body?.error?.code as string | undefined;
    if (code === "wrong_password") return setFailure({ current: errors.wrong_password });
    if (code === "password_too_short") return setFailure({ next: errors.password_too_short });
    if (code === "password_unchanged") return setFailure({ next: errors.password_unchanged });
    setFailure({ form: body?.error?.message ?? errors.unexpected });
  }

  return (
    // method="post": without JavaScript the typed text must not go to the URL
    <form ref={form} method="post" onSubmit={submit} noValidate>
      <noscript>
        <p>{labels.noScript}</p>
      </noscript>
      <ErrorMessage>{failure.form}</ErrorMessage>
      <Field
        id="currentPassword"
        name="currentPassword"
        label={labels.current}
        error={failure.current}
        type="password"
        autoComplete="current-password"
        aria-required="true"
      />
      <Field
        id="newPassword"
        name="newPassword"
        label={labels.next}
        hint={labels.nextHint}
        error={failure.next}
        type="password"
        autoComplete="new-password"
        aria-required="true"
      />
      <button type="submit" className="button" aria-disabled={pending}>
        {pending ? labels.pending : labels.submit}
      </button>
    </form>
  );
}
