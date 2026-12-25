"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Reads the page again when the person comes back to the tab. The scroll and the focus stay.
// The server checks the access again too: without it, the answer replaces what was on the screen
export function RefreshOnReturn() {
  const router = useRouter();

  useEffect(() => {
    const refresh = () => {
      // Without a network, Next would replace the page with the error page of the browser
      if (document.visibilityState === "visible" && navigator.onLine) router.refresh();
    };
    // A page brought back whole by the "back" button of the browser
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) router.refresh();
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("pageshow", restored);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("pageshow", restored);
    };
  }, [router]);

  return null;
}
