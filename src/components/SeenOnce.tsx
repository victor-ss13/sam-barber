"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

// Marks itself the first time it enters the screen, and stays marked
export function SeenOnce({ children }: { children: ReactNode }) {
  const element = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setSeen(true);
      observer.disconnect();
    });
    observer.observe(element.current!);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={element} data-seen={seen || undefined}>
      {children}
    </div>
  );
}
