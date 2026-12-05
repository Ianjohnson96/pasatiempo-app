import { describe, expect, it } from "vitest";
import { alertEmail, esc, summaryEmail } from "./email";
import type { WorkOrder } from "./types";

function wo(over: Partial<WorkOrder> = {}): WorkOrder {
  return {
    id: "x",
    number: 1042,
    title: "Ice machine leaking",
    details: null,
    areaId: null,
    areaName: "Kitchen",
    department: "clubhouse",
    spot: null,
    itemId: null,
    itemName: null,
    priority: "normal",
    status: "open",
    holdReason: null,
    expectedOn: null,
    assignee: null,
    reportedBy: "kelly@x",
    dueOn: null,
    timingNote: null,
    seenAt: null,
    seenBy: null,
    scheduleId: null,
    scheduledFor: null,
    createdAt: "2026-12-04T15:10:00Z",
    updatedAt: "2026-12-04T15:10:00Z",
    startedAt: null,
    doneAt: null,
    queuePos: null,
    ...over,
  };
}

const ctx = { site: "https://app.example", actor: "Patrick Furtado", reporter: "Kelly Chan" };

describe("alert emails", () => {
  it("urgent reports say so in the subject and link to the job", () => {
    const m = alertEmail({ kind: "created", priority: "urgent" }, wo({ priority: "urgent", details: "Puddle every morning" }), ctx)!;
    expect(m.subject).toBe("Urgent: Ice machine leaking (#1042)");
    expect(m.html).toContain("https://app.example/admin/fix-me/wo/1042");
    expect(m.html).toContain("Puddle every morning");
    expect(m.text).toContain("URGENT");
  });

  it("fixed tells the reporter what was done and how to say it's still not right", () => {
    const m = alertEmail({ kind: "status", to: "done" }, wo({ status: "done", doneAt: "2026-12-05T18:00:00Z" }), { ...ctx, note: "Replaced the drain line" })!;
    expect(m.subject).toBe("Fixed: Ice machine leaking (#1042)");
    expect(m.html).toContain("Replaced the drain line");
    expect(m.html).toContain("add an update");
    expect(m.html).not.toContain("photo");
  });

  it("fixed mentions the after photo when there is one", () => {
    const m = alertEmail({ kind: "status", to: "done" }, wo({ status: "done", doneAt: "2026-12-05T18:00:00Z" }), { ...ctx, photos: 1 })!;
    expect(m.html).toContain("There's a photo of the finished repair");
    expect(m.html).toContain("See the photo");
  });

  it("waiting names the reason and the expected date", () => {
    const m = alertEmail({ kind: "status", to: "on_hold" }, wo({ status: "on_hold", holdReason: "Getting parts: gasket from the maker", expectedOn: "2026-12-09" }), ctx)!;
    expect(m.subject).toBe("Getting parts: Ice machine leaking (#1042)");
    expect(m.html).toContain("Expected Wed, Dec 9");
    expect(m.html).toContain("gasket from the maker");
  });

  it("still broken goes to the team with what's wrong", () => {
    const m = alertEmail({ kind: "status", to: "open" }, wo(), { ...ctx, actor: "Kelly Chan", note: "Leaking again" })!;
    expect(m.subject).toBe("Still broken: Ice machine leaking (#1042)");
    expect(m.html).toContain("Leaking again");
  });

  it("push-only events have no email", () => {
    expect(alertEmail({ kind: "comment" }, wo(), ctx)).toBeNull();
    expect(alertEmail({ kind: "status", to: "in_progress" }, wo(), ctx)).toBeNull();
  });

  it("escapes what people type", () => {
    const m = alertEmail({ kind: "created", priority: "urgent" }, wo({ title: "<script>x</script>" }), ctx)!;
    expect(m.html).not.toContain("<script>x");
    expect(esc(`a&b"c'`)).toBe("a&amp;b&quot;c&#39;");
  });
});

describe("summary email", () => {
  it("counts the items and says where each stands", () => {
    const names = (e: string | null) => (e === "pat@x" ? "Patrick" : "Someone");
    const m = summaryEmail(
      [
        { title: "Urgent", jobs: [wo({ priority: "urgent", status: "in_progress", assignee: "pat@x" })] },
        { title: "Waiting", jobs: [wo({ number: 1039, status: "on_hold", holdReason: "Getting parts", expectedOn: "2026-12-03" })] },
      ],
      "2026-12-05",
      names,
      "https://app.example",
      "daily",
    );
    expect(m.subject).toBe("Fix Me, Sat, Dec 5: 2 items");
    expect(m.html).toContain("Patrick is on it");
    expect(m.text).toContain("Getting parts, was expected Thu, Dec 3");
  });

  it("an empty summary says everything is done", () => {
    expect(summaryEmail([{ title: "Urgent", jobs: [] }], "2026-12-05", () => "", "https://app.example", "weekly").html).toContain("Every job is done");
  });
});
