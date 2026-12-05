import type { Status, WorkOrder } from "./types";

// The team's queue: the order Patrick and his assistant will take jobs in.
// One shared line for the two of them, each job showing who's doing it.
// Everyone can see it, so a reporter knows "3rd in line" without asking.
// Only the techs change it. The line holds jobs nobody has started: once a
// job is started, waiting, done or cancelled it leaves the line (it's no
// longer "next", it's on the go). Pure, so it's tested (queue.test.ts); actions.ts writes the
// positions this returns.

const WAITING_TO_START: readonly Status[] = ["open"];

type Q = Pick<WorkOrder, "id" | "status" | "queuePos">;

/** The jobs in line (not started yet), in order. */
export function inLine<T extends Q>(all: readonly T[]): T[] {
  return all.filter((w) => w.queuePos != null && WAITING_TO_START.includes(w.status)).sort((a, b) => a.queuePos! - b.queuePos!);
}

/** Each queued job's place in line, from 1. */
export function places(all: readonly Q[]): Map<string, number> {
  return new Map(inLine(all).map((w, i) => [w.id, i + 1]));
}

export type QueueMove = "add" | "next" | "up" | "down" | "remove";

/** The new order of ids after a move. No-ops return the line unchanged. */
export function reorder(line: readonly string[], id: string, move: QueueMove): string[] {
  const out = line.filter((x) => x !== id);
  const at = line.indexOf(id);
  switch (move) {
    case "add":
      return at === -1 ? [...line, id] : [...line];
    case "next":
      return [id, ...out];
    case "remove":
      return out;
    case "up":
      if (at <= 0) return [...line];
      out.splice(at - 1, 0, id);
      return out;
    case "down":
      if (at === -1 || at === line.length - 1) return [...line];
      out.splice(at + 1, 0, id);
      return out;
  }
}

/** "Next up", "2nd in line", "11th in line". */
export function placeText(n: number): string {
  if (n === 1) return "Next up";
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (({ 1: "st", 2: "nd", 3: "rd" }) as Record<number, string>)[n % 10] ?? "th";
  return `${n}${s} in line`;
}
