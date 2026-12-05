import { describe, expect, it } from "vitest";
import { age, can, canMove, compareWorkOrders, initials, isOverdue, matchesFilter, matchesSearch, nameOf, primaryStep, viewRole } from "./rules";
import type { WorkOrder } from "./types";

function wo(over: Partial<WorkOrder> = {}): WorkOrder {
  return {
    id: "x",
    number: 1001,
    title: "Ice machine leaking",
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
    reportedBy: "pat@pasatiempo.com",
    dueOn: null,
    timingNote: null,
    seenAt: null,
    seenBy: null,
    scheduleId: null,
    scheduledFor: null,
    createdAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-01T10:00:00Z",
    startedAt: null,
    doneAt: null,
    queuePos: null,
    ...over,
  };
}

describe("permissions", () => {
  const mine = wo({ reportedBy: "pat@pasatiempo.com" });
  const theirs = wo({ reportedBy: "sam@pasatiempo.com" });

  it("lets admins run the app and hand jobs out, but not work them", () => {
    expect(can("admin", "delete", "a@x", theirs)).toBe(true);
    expect(can("admin", "schedules", "a@x")).toBe(true);
    expect(can("admin", "edit", "a@x", theirs)).toBe(true);
    expect(can("admin", "status", "a@x", theirs)).toBe(false);
    expect(can("admin", "assign", "a@x", theirs)).toBe(true);
    expect(can("admin", "queue", "a@x", theirs)).toBe(false);
  });

  it("lets techs work, edit, hand off and order any job, and run the planner, but not delete or change settings", () => {
    for (const a of ["status", "assign", "queue", "edit", "priority", "cancel"] as const) expect(can("tech", a, "t@x", theirs)).toBe(true);
    expect(can("tech", "plan", "t@x")).toBe(true);
    expect(can("tech", "delete", "t@x", theirs)).toBe(false);
    expect(can("tech", "schedules", "t@x")).toBe(false);
  });

  it("keeps the planner to the techs and admins", () => {
    expect(can("admin", "plan", "a@x")).toBe(true);
    expect(can("reporter", "plan", "r@x")).toBe(false);
  });

  it("lets reporters edit their own report (urgency too) until it's done, and cancel it while it's new", () => {
    const me = "pat@pasatiempo.com";
    expect(can("reporter", "edit", me, mine)).toBe(true);
    expect(can("reporter", "priority", me, { ...mine, status: "in_progress" })).toBe(true);
    expect(can("reporter", "edit", me, { ...mine, status: "done" })).toBe(false);
    expect(can("reporter", "edit", me, theirs)).toBe(false);
    expect(can("reporter", "cancel", me, mine)).toBe(true);
    expect(can("reporter", "cancel", me, { ...mine, status: "in_progress" })).toBe(false);
  });

  it("never lets a reporter work a job: no status, handing off or queue", () => {
    for (const a of ["status", "assign", "queue"] as const) expect(can("reporter", a, "pat@pasatiempo.com", mine)).toBe(false);
  });

  it("lets everyone report, follow and comment", () => {
    for (const a of ["create", "follow", "comment"] as const) expect(can("reporter", a, "pat@pasatiempo.com", theirs)).toBe(true);
  });

  it("gives nothing without a role", () => {
    expect(can(null, "comment", "a@x", mine)).toBe(false);
  });
});

describe("status flow", () => {
  it("allows the normal path and reopening", () => {
    expect(canMove("open", "in_progress")).toBe(true);
    expect(canMove("in_progress", "done")).toBe(true);
    expect(canMove("done", "open")).toBe(true);
  });

  it("refuses jumps that make no sense", () => {
    expect(canMove("done", "on_hold")).toBe(false);
    expect(canMove("cancelled", "done")).toBe(false);
  });

  it("offers the likely next step", () => {
    expect(primaryStep("open").label).toBe("Start");
    expect(primaryStep("in_progress").to).toBe("done");
    expect(primaryStep("done").to).toBe("open");
  });
});

describe("sorting and filtering", () => {
  const today = "2026-12-04";

  it("puts urgent first, then overdue, then oldest", () => {
    const list = [
      wo({ id: "old", createdAt: "2026-11-01T00:00:00Z" }),
      wo({ id: "urgent", priority: "urgent", createdAt: "2026-12-03T00:00:00Z" }),
      wo({ id: "overdue", dueOn: "2026-12-01", createdAt: "2026-12-02T00:00:00Z" }),
      wo({ id: "done", status: "done", doneAt: "2026-12-04T00:00:00Z" }),
    ].sort(compareWorkOrders(today));
    expect(list.map((w) => w.id)).toEqual(["urgent", "overdue", "old", "done"]);
  });

  it("knows overdue only for active work", () => {
    expect(isOverdue(wo({ dueOn: "2026-12-01" }), today)).toBe(true);
    expect(isOverdue(wo({ dueOn: "2026-12-01", status: "done" }), today)).toBe(false);
  });

  it("filters mine, new, waiting and done", () => {
    const me = "t@pasatiempo.com";
    expect(matchesFilter(wo({ assignee: me }), "mine", me)).toBe(true);
    expect(matchesFilter(wo(), "new", me)).toBe(true);
    expect(matchesFilter(wo({ status: "in_progress" }), "new", me)).toBe(false);
    expect(matchesFilter(wo({ status: "on_hold" }), "on_hold", me)).toBe(true);
    expect(matchesFilter(wo({ status: "cancelled" }), "done", me)).toBe(true);
  });

  it("searches by number, title and area", () => {
    expect(matchesSearch(wo(), "#1001")).toBe(true);
    expect(matchesSearch(wo(), "kitchen")).toBe(true);
    expect(matchesSearch(wo(), "cart")).toBe(false);
  });
});

describe("display helpers", () => {
  it("formats age", () => {
    const now = new Date("2026-12-04T12:00:00Z");
    expect(age("2026-12-04T11:59:40Z", now)).toBe("just now");
    expect(age("2026-12-04T09:00:00Z", now)).toBe("3h");
    expect(age("2026-12-01T12:00:00Z", now)).toBe("3d");
  });

  it("names people", () => {
    const people = [{ email: "ian@x", name: "Ian Johnson", role: "admin" as const }];
    expect(nameOf("ian@x", people)).toBe("Ian Johnson");
    expect(nameOf("sam@x", people)).toBe("Sam");
    expect(nameOf(null, people)).toBe("Nobody yet");
    expect(initials("Ian Johnson")).toBe("IJ");
  });
});

describe("viewRole", () => {
  it("lets an admin see Fix Me as a tech or a reporter, and nobody else switch", () => {
    expect(viewRole("admin", "tech")).toBe("tech");
    expect(viewRole("admin", "reporter")).toBe("reporter");
    expect(viewRole("admin", undefined)).toBe("admin");
    expect(viewRole("admin", "super")).toBe("admin");
    expect(viewRole("reporter", "tech")).toBe("reporter");
    expect(viewRole("tech", "reporter")).toBe("tech");
  });
});
