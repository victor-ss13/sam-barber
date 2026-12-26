// The sending of the small forms of the customer: one request at a time, and an answer that never
// arrived is said, not hidden
import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

export function useSend(unknown: string) {
  const [problem, setProblem] = useState<{ text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const sending = useRef(false);
  const alert = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (problem) alert.current?.focus();
  }, [problem]);

  function send(task: () => Promise<void>) {
    // A second click arrives before "pending" is on the screen
    if (sending.current) return;
    sending.current = true;
    setProblem(null);
    startTransition(async () => {
      try {
        await task();
      } catch (failure) {
        // A redirect is an answer, not a lost one
        unstable_rethrow(failure);
        setProblem({ text: unknown });
      } finally {
        sending.current = false;
      }
    });
  }

  return { send, pending, problem: pending ? undefined : problem?.text, setProblem, alert };
}

// Seconds until another code may be asked
export function useCountdown() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  return [left, setLeft] as const;
}
