import { describe, expect, it } from "vitest";
import { buildReport, duration, emptyBuckets, median, periodRange, reportCsv } from "./reports";
import type { WorkOrder } from "./types";

const T = "2026-12-04"; // a Friday

function wo(over: Partial<WorkOrder>): WorkOrder {
  return {
    id: "w",
    number: 1001,
    title: "Job",
    details: null,
    areaId: "a1",
    areaName: "Kitchen",
    department: "clubhouse",
    spot: null,
    itemId: null,
    itemName: null,
    vendorId: null,
    vendorName: null,
    priority: "normal",
    status: "open",
    holdReason: null,
    expectedOn: null,
    assignee: null,
    reportedBy: "k@x",
    dueOn: null,
    timingNote: null,
    seenAt: null,
    seenBy: null,
    scheduleId: null,
    scheduledFor: null,
    createdAt: "2026-12-01T17:00:00Z",
    updatedAt: "2026-12-01T17:00:00Z",
    startedAt: null,
    doneAt: null,
    queuePos: null,
    ...over,
  };
}

describe("periods", () => {
  it("counts back from today and picks a bucket size", () => {
    expect(periodRange("7d", T)).toMatchObject({ from: "2026-11-28", to: T, bucket: "day" });
    expect(periodRange("30d", T)).toMatchObject({ from: "2026-11-05", bucket: "week" });
    expect(periodRange("year", T)).toMatchObject({ from: "2026-01-01", bucket: "month" });
  });

  it("makes every bucket, weeks from Monday", () => {
    const w = emptyBuckets(periodRange("30d", T));
    expect(w[0].start).toBe("2026-11-02"); // the Monday of Nov 5's week
    expect(w.at(-1)!.start).toBe("2026-11-30");
    expect(w).toHaveLength(5);
    expect(emptyBuckets(periodRange("7d", T)).map((b) => b.label)).toEqual(["Sat 28", "Sun 29", "Mon 30", "Tue 1", "Wed 2", "Thu 3", "Fri 4"]);
    expect(emptyBuckets(periodRange("year", T))).toHaveLength(12);
  });
});

describe("buildReport", () => {
  const r30 = periodRange("30d", T);

  it("counts reported, recurring, fixed and open, leaving cancelled out", () => {
    const jobs = [
      wo({ id: "1" }),
      wo({ id: "2", scheduleId: "s", reportedBy: "scheduled" }),
      wo({ id: "3", status: "done", doneAt: "2026-12-02T17:00:00Z", startedAt: "2026-12-01T19:00:00Z" }),
      wo({ id: "4", status: "cancelled" }),
      wo({ id: "5", createdAt: "2026-09-01T17:00:00Z", status: "on_hold", dueOn: "2026-10-01" }),
    ];
    const r = buildReport(jobs, r30, T);
    expect(r.reported).toBe(2); // 1 and 3 (2 is recurring, 4 cancelled, 5 before the period)
    expect(r.recurring).toBe(1);
    expect(r.fixed).toBe(1);
    expect(r.openNow).toBe(3); // 1, 2, 5
    expect(r.lateNow).toBe(1);
    expect(r.fixHours).toBe(24);
    expect(r.startHours).toBe(2);
    expect(r.oldestOpen[0].id).toBe("5");
  });

  it("uses the club's day, not UTC, for what falls in the period", () => {
    // 2026-11-05 at 04:00 UTC is still Nov 4 in California: before a period starting Nov 5.
    const r = buildReport([wo({ createdAt: "2026-11-05T04:00:00Z" })], r30, T);
    expect(r.reported).toBe(0);
  });

  it("works out on-time from fixed jobs that had a date", () => {
    const jobs = [
      wo({ id: "a", status: "done", dueOn: "2026-12-03", doneAt: "2026-12-02T17:00:00Z" }),
      wo({ id: "b", status: "done", dueOn: "2026-12-01", doneAt: "2026-12-03T17:00:00Z" }),
      wo({ id: "c", status: "done", doneAt: "2026-12-03T17:00:00Z" }),
    ];
    const r = buildReport(jobs, r30, T);
    expect(r.onTimePct).toBe(50);
    expect(r.onTimeOf).toBe(2);
  });

  it("fills the chart and the tables", () => {
    const jobs = [
      wo({ id: "1", itemId: "i1", itemName: "Ice machine", vendorId: "v1", vendorName: "Coastal" }),
      wo({ id: "2", itemId: "i1", itemName: "Ice machine", status: "done", doneAt: "2026-12-03T17:00:00Z", assignee: "pat@x" }),
      wo({ id: "3", areaId: "a2", areaName: "Cart barn", priority: "urgent", createdAt: "2026-11-10T17:00:00Z" }),
    ];
    const r = buildReport(jobs, r30, T);
    const week = r.buckets.find((b) => b.start === "2026-11-30")!;
    expect(week).toMatchObject({ reported: 2, fixed: 1 });
    expect(r.byArea.map((a) => [a.name, a.reported, a.open])).toEqual([
      ["Kitchen", 2, 1],
      ["Cart barn", 1, 1],
    ]);
    expect(r.byItem[0]).toMatchObject({ name: "Ice machine", reported: 2, fixed: 1 });
    expect(r.byVendor[0]).toMatchObject({ name: "Coastal", open: 1 });
    expect(r.byPriority.find((p) => p.priority === "urgent")!.reported).toBe(1);
    expect(r.byTech).toEqual([{ email: "pat@x", fixed: 1 }]);
  });
});

describe("helpers", () => {
  it("takes the median", () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 10])).toBe(2.5);
  });

  it("says how long in plain words", () => {
    expect(duration(null)).toBe("—");
    expect(duration(0.4)).toBe("Under an hour");
    expect(duration(5)).toBe("5 hours");
    expect(duration(72)).toBe("3 days");
    expect(duration(24 * 30)).toBe("4 weeks");
  });
});

describe("reportCsv", () => {
  it("writes one row per job in the period and keeps spreadsheets from running formulas", () => {
    const csv = reportCsv(
      [
        wo({ number: 1002, title: '=HYPERLINK("x")', status: "done", doneAt: "2026-12-02T17:00:00Z" }),
        wo({ number: 1001, title: "Leak, under sink" }),
        wo({ number: 900, createdAt: "2026-01-01T17:00:00Z", status: "done", doneAt: "2026-01-02T17:00:00Z" }),
      ],
      periodRange("30d", T),
      () => "Kim",
    );
    const lines = csv.trim().split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[0].startsWith("Job,What,Area")).toBe(true);
    expect(lines[1]).toContain('1001,"Leak, under sink",Kitchen');
    expect(lines[2]).toContain(`"'=HYPERLINK(""x"")"`);
    expect(lines[2]).toContain(",24,");
  });
});
