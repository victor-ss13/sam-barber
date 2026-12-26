"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import styles from "./Home.module.scss";

// The booking button at the bottom of a phone: from when the one of the first screen is left
// behind until the closing one arrives. Past it, at the footer, it stays away
export function FixedBooking({ label }: { label: string }) {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const first = document.getElementById("book-first")!;
    const last = document.getElementById("book-last")!;
    let frame = 0;
    const read = () => {
      frame = 0;
      const left = first.getBoundingClientRect().bottom < 0;
      setShown(left && last.getBoundingClientRect().top > window.innerHeight);
    };
    const ask = () => (frame ||= requestAnimationFrame(read));
    read();
    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", ask);
      window.removeEventListener("resize", ask);
    };
  }, []);

  // Hidden takes it out of the keyboard and of screen readers too
  return (
    <div className={styles.fixed} data-shown={shown || undefined}>
      <Link href="/agendar" className="button" data-book>
        {label}
      </Link>
    </div>
  );
}
