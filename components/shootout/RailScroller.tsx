"use client";

import { useEffect } from "react";

// On a phone the round rail scrolls sideways; bring the round in play into
// view, so a member in February isn't looking at November.
export default function RailScroller() {
  useEffect(() => {
    const rail = document.querySelector<HTMLElement>(".sho-rail");
    const now = rail?.querySelector<HTMLElement>("li.now");
    if (rail && now && rail.scrollWidth > rail.clientWidth) rail.scrollLeft = Math.max(0, now.offsetLeft - 64);
  }, []);
  return null;
}
