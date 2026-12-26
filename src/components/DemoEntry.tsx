"use client";

import { useEffect, useRef, useState } from "react";
import { ErrorMessage } from "@/components/ErrorMessage";

type DemoRole = "admin" | "barber";

type DemoEntryProps = {
  // R31: one button for each
  buttons: { role: DemoRole; label: string }[];
  failed: string;
  buttonClassName: string;
  className?: string;
};

export function DemoEntry({ buttons, failed, buttonClassName, className }: DemoEntryProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const message = useRef<HTMLDivElement>(null);
  const sending = useRef(false);

  useEffect(() => {
    if (error) message.current?.focus();
  }, [error]);

  // Coming back with "back" may show the page as it was left, with the buttons waiting
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      sending.current = false;
      setPending(false);
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  async function enter(role: DemoRole) {
    if (sending.current) return; // a second click before the screen changes
    sending.current = true;
    setPending(true);
    setError("");
    const response = await fetch("/api/auth/sign-in/demo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role }),
    }).catch(() => null);

    if (!response?.ok) {
      sending.current = false;
      setPending(false);
      return setError(failed);
    }
    // A whole new document: nothing of the access before stays in the router cache
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/equipe?entrada=1");
  }

  // One element, so that the empty region of the message takes no place in a row
  return (
    <div>
      <div ref={message} tabIndex={-1}>
        <ErrorMessage>{error}</ErrorMessage>
      </div>
      <div className={className}>
        {buttons.map(({ role, label }) => (
          <button
            key={role}
            type="button"
            className={buttonClassName}
            aria-disabled={pending}
            onClick={() => enter(role)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
