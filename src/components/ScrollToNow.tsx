"use client";

import { useEffect } from "react";

// Lives as long as the page is not reloaded: going to a detail and back does not scroll again
let opened = false;

// Moves only the scroll, never the focus
export function ScrollToNow() {
  useEffect(() => {
    if (opened) return;
    opened = true;
    // The line of the time scale or the one of the list: whichever this screen size shows
    const line = [...document.querySelectorAll("[data-now]")].find(
      (element) => element.getClientRects().length,
    );
    line?.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
  }, []);

  return null;
}
