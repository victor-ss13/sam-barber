"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorMessage } from "@/components/ErrorMessage";

type SignOutButtonProps = {
  label: string;
  failed: string;
  className?: string;
  // Where one goes after leaving
  to?: string;
};

export function SignOutButton(props: SignOutButtonProps) {
  const { label, failed, className = "button", to = "/equipe/entrar" } = props;
  const router = useRouter();
  const [error, setError] = useState("");

  async function signOut() {
    setError("");
    const response = await fetch("/api/auth/sign-out", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    }).catch(() => null);

    if (!response?.ok) return setError(failed);
    router.replace(to);
    // Drops internal pages from the router cache
    router.refresh();
  }

  return (
    <>
      <ErrorMessage>{error}</ErrorMessage>
      <button type="button" className={className} onClick={signOut}>
        {label}
      </button>
    </>
  );
}
