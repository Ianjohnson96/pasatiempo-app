import { describe, expect, it } from "vitest";
import { byDay, comingUp, dayLabel, overdueJobs, planEvents } from "./planner";
import type { Schedule, WorkOrder } from "./types";

const T = "2026-12-04"; // a Friday

function wo(over: Partial<WorkOrder>): WorkOrder {
  return {
    id: "w",
    number: 1001,
    title: "Job",
    details: null,
    areaId: null,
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
    createdAt: "2026-12-01T15:00:00Z",
    updatedAt: "2026-12-01T15:00:00Z",
    startedAt: null,
    doneAt: null,
    queuePos: null,
    ...over,
  };
}

function sch(over: Partial<Schedule>): Schedule {
  return {
    id: "s",
    title: "Cart fleet battery water",
    details: null,
    areaId: null,
    areaName: "Cart barn",
    itemId: null,
    itemName: null,
    priority: "normal",
    assignee: null,
    rule: { freq: "week", every: 1, weekdays: [1], basis: "calendar" },
    startOn: "2026-11-02",
    leadDays: 0,
    nextDueOn: "2026-12-07",
    lastCreatedOn: null,
    active: true,
    ...over,
  };
}

describe("the planner", () => {
  it("puts jobs and upcoming recurring dates on their days, in order", () => {
    const ev = planEvents([wo({ id: "a", dueOn: "2026-12-08", title: "Fix the gate" })], [sch({})], "2026-12-01", "2026-12-14", T);
    expect(ev.map((e) => [e.date, e.kind, e.title])).toEqual([
      ["2026-12-07", "planned", "Cart fleet battery water"],
      ["2026-12-08", "job", "Fix the gate"],
      ["2026-12-14", "planned", "Cart fleet battery water"],
    ]);
  });

  it("marks only a recurring job's very next date as the one that can be made now or skipped", () => {
    const ev = planEvents([], [sch({})], T, "2026-12-21", T);
    expect(ev.map((e) => e.next)).toEqual([true, false, false]);
  });

  it("doesn't show a recurring date twice once its job is made", () => {
    const made = wo({ id: "m", scheduleId: "s", scheduledFor: "2026-12-07", dueOn: "2026-12-07", title: "Cart fleet battery water" });
    const ev = planEvents([made], [sch({ nextDueOn: "2026-12-14" })], T, "2026-12-14", T);
    expect(ev.map((e) => [e.date, e.kind, e.recurring])).toEqual([
      ["2026-12-07", "job", true],
      ["2026-12-14", "planned", true],
    ]);
  });

  it("says when a job with lead time will appear, if that's still ahead", () => {
    const [first] = planEvents([], [sch({ leadDays: 2 })], T, "2026-12-07", T);
    expect(first.appearsOn).toBe("2026-12-05");
    const [soon] = planEvents([], [sch({ leadDays: 5 })], T, "2026-12-07", T);
    expect(soon.appearsOn).toBeNull();
  });

  it("leaves out paused recurring jobs and cancelled jobs", () => {
    const ev = planEvents([wo({ status: "cancelled", dueOn: "2026-12-05" })], [sch({ active: false })], T, "2026-12-14", T);
    expect(ev).toEqual([]);
  });

  it("flags overdue open jobs, and coming up leaves finished ones out", () => {
    const jobs = [wo({ id: "late", dueOn: "2026-12-02" }), wo({ id: "done", dueOn: "2026-12-05", status: "done" }), wo({ id: "soon", dueOn: "2026-12-05" })];
    expect(overdueJobs(jobs, T).map((e) => [e.key, e.kind])).toEqual([["late", "late"]]);
    expect(comingUp(jobs, [], T).map((e) => e.key)).toEqual(["soon"]);
  });

  it("groups by day and names the near ones", () => {
    const ev = planEvents([wo({ id: "a", dueOn: T }), wo({ id: "b", dueOn: T })], [], T, T, T);
    expect(byDay(ev).map(([d, l]) => [d, l.length])).toEqual([[T, 2]]);
    expect([T, "2026-12-05", "2026-12-07"].map((d) => dayLabel(d, T))).toEqual(["Today", "Tomorrow", "Mon, Dec 7"]);
  });
});
