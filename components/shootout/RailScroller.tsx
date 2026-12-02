"use client";

import { useEffect } from "react";

// On a phone the round rail scrolls sideways; bring the round in play into
// view, so a member in February isn't looking at November.
export default function RailScroller() {
  useEffect(() => {
    const rail = document.querySelector<HTMLElement>(".sho-rail");
    const now = rail?.querySelector<HTMLElement>("li.now");
    if (!rail || !now || rail.scrollWidth <= rail.clientWidth) return;
    // Measured against the rail itself: the round in play lines up with the
    // page's left margin, never half cut off at the screen edge.
    const pad = parseFloat(getComputedStyle(rail).paddingLeft) || 0;
    const x = now.getBoundingClientRect().left - rail.getBoundingClientRect().left + rail.scrollLeft - pad;
    rail.scrollLeft = Math.max(0, x);
  }, []);
  return null;
}
