"use client";

import { useEffect } from "react";

// The schedule in the header and the bracket below are linked: swipe either
// one sideways and the other follows, round for round; tap a round in the
// schedule and the bracket (or the match list) goes to it. Both open on the
// round in play, so a member in February isn't looking at November.
//
// The two scroll by different amounts (five short schedule steps against wide
// bracket columns), so positions are matched round by round: the round at the
// left edge of one is the round at the left edge of the other, with the last
// stretch of each matched end to end.

const RAIL = ".sho-rail";
const DRAW = ".sho-draw-scroll";

/** Content-relative left edge of each round, measured from the first. */
function stops(scroller: HTMLElement, items: HTMLElement[]): number[] {
  if (!items.length) return [];
  const at = (el: HTMLElement) => el.getBoundingClientRect().left - scroller.getBoundingClientRect().left + scroller.scrollLeft;
  const first = at(items[0]);
  return items.map((el) => at(el) - first);
}

function railItems(rail: HTMLElement): HTMLElement[] {
  return [...rail.querySelectorAll<HTMLElement>(":scope > li")];
}

function drawItems(draw: HTMLElement): HTMLElement[] {
  return [...draw.querySelectorAll<HTMLElement>(".sho-draw > .sho-col:not(.sho-draw-rail)")];
}

const maxScroll = (el: HTMLElement) => Math.max(0, el.scrollWidth - el.clientWidth);

/**
 * Matching scroll positions, as pairs [from, to], strictly rising in `from`:
 * the rounds both sides can reach, then the two ends together.
 */
function pairs(from: HTMLElement, fromStops: number[], to: HTMLElement, toStops: number[]): [number, number][] {
  const fMax = maxScroll(from);
  const tMax = maxScroll(to);
  const n = Math.min(fromStops.length, toStops.length);
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const f = Math.min(fromStops[i], fMax);
    const t = Math.min(toStops[i], tMax);
    if (f >= fMax || t >= tMax) break;
    if (!out.length || f > out[out.length - 1][0]) out.push([f, t]);
  }
  out.push([fMax, tMax]);
  return out;
}

function map(x: number, ps: [number, number][]): number {
  if (x <= ps[0][0]) return ps[0][1];
  for (let i = 1; i < ps.length; i++) {
    const [f0, t0] = ps[i - 1];
    const [f1, t1] = ps[i];
    if (x <= f1) return f1 === f0 ? t1 : t0 + ((x - f0) / (f1 - f0)) * (t1 - t0);
  }
  return ps[ps.length - 1][1];
}

// While one follows the other it mustn't snap to a round on every step; its
// snapping comes back once the swipe settles, landing it on the matching round.
const settle = new WeakMap<HTMLElement, number>();
function hold(el: HTMLElement) {
  el.style.scrollSnapType = "none";
  window.clearTimeout(settle.get(el));
  settle.set(el, window.setTimeout(() => (el.style.scrollSnapType = ""), 160));
}

/** Sets `to` from where `from` is scrolled, if both scroll sideways. */
function follow(from: HTMLElement, to: HTMLElement) {
  if (maxScroll(from) === 0 || maxScroll(to) === 0) return;
  hold(to);
  const isRail = from.matches(RAIL);
  const fs = stops(from, isRail ? railItems(from) : drawItems(from));
  const ts = stops(to, isRail ? drawItems(to) : railItems(to));
  to.scrollLeft = map(from.scrollLeft, pairs(from, fs, to, ts));
}

export default function RailScroller() {
  useEffect(() => {
    const rail = document.querySelector<HTMLElement>(RAIL);
    if (!rail) return;
    const draw = () => document.querySelector<HTMLElement>(DRAW);

    // Open on the round in play, lined up with the page's left margin.
    const now = rail.querySelector<HTMLElement>("li.now");
    if (now && maxScroll(rail) > 0) {
      const at = stops(rail, [railItems(rail)[0], now]);
      rail.scrollLeft = Math.max(0, at[1] ?? 0);
    }
    const d0 = draw();
    if (d0) follow(rail, d0);

    // Only the one being swiped leads; the other's scroll events are ours.
    let lead: HTMLElement | null = null;
    const touch = (e: Event) => {
      const t = e.target as Element | null;
      lead = (t?.closest(RAIL) as HTMLElement | null) ?? (t?.closest(DRAW) as HTMLElement | null) ?? null;
    };
    const onScroll = (e: Event) => {
      const t = e.target;
      if (!(t instanceof HTMLElement) || t !== lead) return;
      const other = t === rail ? draw() : rail;
      if (other) follow(t, other);
    };
    // The bracket mounts again whenever its tab is chosen: bring it to the schedule.
    const onDrawReady = () => {
      const d = draw();
      if (d) follow(rail, d);
    };
    // A round tapped in the schedule: slide both there.
    const onClick = (e: MouseEvent) => {
      const li = (e.target as Element | null)?.closest<HTMLElement>(`${RAIL} > li`);
      if (!li) return;
      const i = railItems(rail).indexOf(li);
      window.dispatchEvent(new CustomEvent("sho:round", { detail: i }));
      const d = draw();
      if (d && maxScroll(d) > 0) {
        // The bracket leads; the schedule follows it there.
        lead = d;
        d.scrollTo({ left: Math.min(stops(d, drawItems(d))[i] ?? 0, maxScroll(d)), behavior: "smooth" });
        return;
      }
      if (maxScroll(rail) > 0) {
        rail.scrollTo({ left: Math.min(stops(rail, railItems(rail))[i] ?? 0, maxScroll(rail)), behavior: "smooth" });
      }
      // Nothing to slide (a wide screen, or the match list): take them to it.
      document.querySelector(".sho-view")?.scrollIntoView({ behavior: "smooth", block: "start" });
    };

    document.addEventListener("touchstart", touch, { capture: true, passive: true });
    document.addEventListener("pointerdown", touch, { capture: true, passive: true });
    document.addEventListener("wheel", touch, { capture: true, passive: true });
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("sho:draw-ready", onDrawReady);
    rail.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("touchstart", touch, { capture: true });
      document.removeEventListener("pointerdown", touch, { capture: true });
      document.removeEventListener("wheel", touch, { capture: true });
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("sho:draw-ready", onDrawReady);
      rail.removeEventListener("click", onClick);
    };
  }, []);
  return null;
}
