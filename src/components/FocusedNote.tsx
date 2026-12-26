"use client";

import { useEffect, useRef, type ReactNode } from "react";

// What the server says after a change that brought the person to this page. It takes the focus, so
// that it is seen and heard. Give it a "key" that changes with each change
export function FocusedNote({ className, children }: { className?: string; children: ReactNode }) {
  const note = useRef<HTMLParagraphElement>(null);
  useEffect(() => note.current?.focus(), []);
  return (
    <p ref={note} tabIndex={-1} className={className}>
      {children}
    </p>
  );
}
