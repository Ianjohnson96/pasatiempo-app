import { addDays, weekdayOf } from "./schedule";

// The reporter's "when": quick needed-by choices that read the way people
// talk. A golf club's weekend is its busiest time, so "before the weekend"
// (Friday) is a real deadline. Pure and tested (when.test.ts).

export type WhenKey = "none" | "today" | "tomorrow" | "weekend" | "date";

export const WHEN_LABEL: Record<WhenKey, string> = {
  none: "No set date",
  today: "Today",
  tomorrow: "Tomorrow",
  weekend: "Before the weekend",
  date: "Pick a date",
};

/** The needed-by date for a quick choice, or null for "no rush" / a picked date. */
export function whenDate(key: WhenKey, today: string): string | null {
  switch (key) {
    case "today":
      return today;
    case "tomorrow":
      return addDays(today, 1);
    case "weekend": {
      // The coming Friday; from Friday to Sunday that's next week's.
      const wd = weekdayOf(today); // 0 Sunday … 6 Saturday
      const ahead = wd < 5 ? 5 - wd : 12 - wd;
      return addDays(today, ahead);
    }
    default:
      return null;
  }
}
