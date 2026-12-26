"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ErrorMessage } from "@/components/ErrorMessage";

export type Draft = {
  code: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
};
type Notice = { step: number; message: string };
type Memory = {
  draft: Draft | null;
  setDraft: (draft: Draft | null) => void;
  notice: Notice | null;
  setNotice: (notice: Notice | null) => void;
};

const MemoryContext = createContext<Memory | null>(null);

// What was typed, and the code of the submission, while the visitor goes from step to step. It
// sits in the layout, which Next keeps alive between the steps. Never in the URL, in a cookie or
// in the storage of the browser: reloading the page erases it.
export function BookingMemory({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  return <MemoryContext value={{ draft, setDraft, notice, setNotice }}>{children}</MemoryContext>;
}

export function useBookingMemory() {
  const memory = useContext(MemoryContext);
  if (!memory) throw new Error("BookingMemory is missing");
  return memory;
}

// Why the last step sent the visitor back to this one
export function BookingNotice({ step }: { step: number }) {
  const { notice } = useBookingMemory();
  const element = useRef<HTMLDivElement>(null);
  const message = notice?.step === step ? notice.message : undefined;
  useEffect(() => {
    if (message) element.current?.focus();
  }, [message]);
  return (
    <div ref={element} tabIndex={-1}>
      <ErrorMessage>{message}</ErrorMessage>
    </div>
  );
}
