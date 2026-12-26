"use client";

import { useRef, type ReactNode } from "react";
import styles from "./Home.module.scss";

// The links on a phone. <details> opens and closes without JavaScript; this adds Escape and closing
// after a link is chosen
export function HomeMenu({ label, children }: { label: string; children: ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const close = () => menu.current?.removeAttribute("open");

  return (
    <details
      ref={menu}
      className={styles.menu}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !menu.current?.open) return;
        close();
        menu.current.querySelector("summary")?.focus();
      }}
    >
      <summary className="button button-outline">{label}</summary>
      <div
        onClick={(event) => {
          if ((event.target as Element).closest("a")) close();
        }}
      >
        {children}
      </div>
    </details>
  );
}
