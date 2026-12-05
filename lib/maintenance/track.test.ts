import { describe, expect, it } from "vitest";
import { brief, shortDate, stamp, trackSteps } from "./track";
import type { MxPerson, WorkOrder } from "./types";

const people: MxPerson[] = [
  { email: "kelly@x", name: "Kelly Chan", role: "reporter" },
  { email: "pat@x", name: "Patrick Furtado", role: "tech" },
] as MxPerson[];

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

const T = "2026-12-04";
const states = (w: WorkOrder, me = "someone@x") => trackSteps(w, people, me, T).map((s) => s.state);

describe("trackSteps", () => {
  it("a new, unseen job is waiting to be seen", () => {
    const s = trackSteps(wo(), people, "pat@x", T);
    expect(s.map((x) => x.state)).toEqual(["done", "now", "todo", "todo"]);
    expect(s[0]).toMatchObject({ detail: "Kelly", at: "7:10 AM" });
    expect(s[1].detail).toBe("Not yet");
  });

  it("says You for the person looking", () => {
    expect(trackSteps(wo(), people, "kelly@x", T)[0].detail).toBe("You");
  });

  it("an unseen urgent job is flagged", () => {
    expect(trackSteps(wo({ priority: "urgent" }), people, "x", T)[1].tone).toBe("urgent");
  });

  it("seen moves the current step on, with who and when", () => {
    const s = trackSteps(wo({ seenAt: "2026-12-04T16:40:00Z", seenBy: "pat@x" }), people, "x", T);
    expect(s.map((x) => x.state)).toEqual(["done", "done", "todo", "todo"]);
    expect(s[1]).toMatchObject({ detail: "Patrick", at: "8:40 AM" });
  });

  it("working on it names whoever started", () => {
    const s = trackSteps(wo({ status: "in_progress", assignee: "pat@x", startedAt: "2026-12-04T17:00:00Z" }), people, "x", T);
    expect(s.map((x) => x.state)).toEqual(["done", "done", "now", "todo"]);
    expect(s[2]).toMatchObject({ label: "Working on it", detail: "Patrick", at: "9:00 AM" });
  });

  it("a queued job shows its place in line, and who it's for", () => {
    const s = trackSteps(wo({ queuePos: 4, queuePlace: 2, assignee: "pat@x", seenAt: "2026-12-04T16:40:00Z", seenBy: "pat@x" }), people, "x", T);
    expect(s[2]).toMatchObject({ state: "todo", detail: "2nd in line", at: "for Patrick" });
  });

  it("started counts as seen even without a seen stamp (older jobs)", () => {
    expect(states(wo({ status: "in_progress" }))).toEqual(["done", "done", "now", "todo"]);
  });

  it("waiting takes the third step, with the reason and expected date", () => {
    const s = trackSteps(wo({ status: "on_hold", holdReason: "Getting parts: gasket from the maker", expectedOn: "2026-12-09" }), people, "x", T);
    expect(s[2]).toMatchObject({ label: "Waiting", state: "now", tone: "waiting", detail: "Getting parts", at: "Expected Dec 9" });
  });

  it("done fills every step", () => {
    const s = trackSteps(wo({ status: "done", doneAt: "2026-12-05T18:00:00Z", assignee: "pat@x" }), people, "x", T);
    expect(s.map((x) => x.state)).toEqual(["done", "done", "done", "done"]);
    expect(s[3].at).toBe("Dec 5");
  });

  it("scheduled jobs say so", () => {
    expect(trackSteps(wo({ reportedBy: "scheduled" }), people, "x", T)[0]).toMatchObject({ label: "Scheduled", detail: "Recurring" });
  });
});

describe("dates", () => {
  it("shortDate", () => expect(shortDate("2026-12-04")).toBe("Fri, Dec 4"));
  it("brief gives a time for today and a date otherwise, in club time", () => {
    expect(brief("2026-12-05T02:30:00Z", "2026-12-04")).toBe("6:30 PM");
    expect(brief("2026-12-05T08:30:00Z", "2026-12-04")).toBe("Dec 5");
  });
  it("stamp is in club time", () => expect(stamp("2026-12-05T02:30:00Z")).toBe("Dec 4, 6:30 PM"));
});
