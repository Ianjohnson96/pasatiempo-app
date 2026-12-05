import { describe, expect, it } from "vitest";
import { repeatEquipment, teamNow, troubleSpots } from "./overview";
import type { MxPerson, WorkOrder } from "./types";

const T = "2026-12-05";
const NOW = Date.parse("2026-12-05T18:00:00Z");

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
    createdAt: "2026-12-05T15:00:00Z",
    updatedAt: "2026-12-05T15:00:00Z",
    startedAt: null,
    doneAt: null,
    queuePos: null,
    ...over,
  };
}

describe("trouble spots", () => {
  it("lists each stuck job once, under its most serious reason, most serious first", () => {
    const jobs = [
      wo({ id: "stale", status: "in_progress", seenAt: "x", updatedAt: "2026-11-20T15:00:00Z" }),
      wo({ id: "wait", status: "on_hold", seenAt: "x", expectedOn: "2026-12-02" }),
      wo({ id: "late", seenAt: "x", dueOn: "2026-12-03" }),
      wo({ id: "urgent", priority: "urgent", dueOn: "2026-12-01", seenAt: "x" }),
      wo({ id: "unseen", createdAt: "2026-12-03T15:00:00Z" }),
    ];
    const t = troubleSpots(jobs, T, NOW);
    expect(t.map((x) => x.wo.id)).toEqual(["urgent", "late", "wait", "unseen", "stale"]);
    expect(t.map((x) => x.why)).toEqual([
      "Urgent, not started",
      "Was needed Dec 3",
      "Waiting past Dec 2",
      "Not opened by the team in a day",
      "No update since Nov 20",
    ]);
  });

  it("leaves out jobs that are fine, closed, recurring or only just reported", () => {
    const jobs = [
      wo({ id: "fresh" }),
      wo({ id: "seen", seenAt: "x", createdAt: "2026-12-01T15:00:00Z" }),
      wo({ id: "recurring", scheduleId: "s", createdAt: "2026-12-01T15:00:00Z" }),
      wo({ id: "done", status: "done", priority: "urgent", dueOn: "2026-12-01" }),
      wo({ id: "started-urgent", status: "in_progress", priority: "urgent", seenAt: "x" }),
      wo({ id: "waiting-not-due", status: "on_hold", expectedOn: T, seenAt: "x" }),
    ];
    expect(troubleSpots(jobs, T, NOW)).toEqual([]);
  });
});

describe("equipment that keeps breaking", () => {
  it("counts reported jobs in the last 30 days, three or more, most first", () => {
    const fryer = { itemId: "f", itemName: "Fryer" };
    const ice = { itemId: "i", itemName: "Ice machine" };
    const jobs = [
      wo({ ...fryer, createdAt: "2026-12-01T15:00:00Z" }),
      wo({ ...fryer, createdAt: "2026-11-20T15:00:00Z", status: "done" }),
      wo({ ...fryer, createdAt: "2026-11-10T15:00:00Z" }),
      wo({ ...fryer, createdAt: "2026-11-09T15:00:00Z" }),
      wo({ ...ice, createdAt: "2026-12-01T15:00:00Z" }),
      wo({ ...ice, createdAt: "2026-12-02T15:00:00Z" }),
      wo({ ...ice, createdAt: "2026-12-03T15:00:00Z", status: "cancelled" }),
      wo({ ...ice, createdAt: "2026-12-04T15:00:00Z", scheduleId: "s" }),
      wo({ ...ice, createdAt: "2026-10-01T15:00:00Z" }),
    ];
    expect(repeatEquipment(jobs, T)).toEqual([{ id: "f", name: "Fryer", count: 4 }]);
  });
});

describe("the team now", () => {
  const people: MxPerson[] = [
    { email: "p@x", name: "Patrick", role: "tech" },
    { email: "a@x", name: "Alex", role: "tech" },
    { email: "i@x", name: "Ian", role: "admin" },
  ];

  it("shows each tech's latest started job, the rest, waiting and fixed today", () => {
    const jobs = [
      wo({ id: "old", assignee: "p@x", status: "in_progress", startedAt: "2026-12-05T10:00:00Z" }),
      wo({ id: "new", assignee: "p@x", status: "in_progress", startedAt: "2026-12-05T16:00:00Z" }),
      wo({ id: "h", assignee: "p@x", status: "on_hold" }),
      wo({ id: "d1", assignee: "p@x", status: "done", doneAt: "2026-12-05T17:00:00Z" }),
      wo({ id: "d0", assignee: "p@x", status: "done", doneAt: "2026-12-04T17:00:00Z" }),
    ];
    const t = teamNow(jobs, people, T);
    expect(t.map((x) => x.person.name)).toEqual(["Patrick", "Alex"]);
    expect(t[0]).toMatchObject({ alsoOn: 1, waiting: 1, fixedToday: 1 });
    expect(t[0].on?.id).toBe("new");
    expect(t[1]).toMatchObject({ on: null, alsoOn: 0, waiting: 0, fixedToday: 0 });
  });
});
