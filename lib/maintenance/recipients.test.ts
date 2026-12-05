import { describe, expect, it } from "vitest";
import { recipients } from "./recipients";
import type { MxPerson } from "./types";

const people: MxPerson[] = [
  { email: "ian@x", name: "Ian", role: "admin" },
  { email: "tom@x", name: "Tom", role: "tech" },
  { email: "rae@x", name: "Rae", role: "reporter" },
];
const base = { reportedBy: "rae@x", assignee: null, watchers: [], people };

describe("alert recipients", () => {
  it("tells the team about new work but not the reporter who sent it", () => {
    const r = recipients({ kind: "created", priority: "normal" }, { ...base, actor: "rae@x" });
    expect(r.push.sort()).toEqual(["ian@x", "tom@x"]);
    expect(r.email).toEqual([]);
  });

  it("emails the whole team about urgent work, techs included", () => {
    const r = recipients({ kind: "created", priority: "urgent" }, { ...base, actor: "rae@x" });
    expect(r.email.sort()).toEqual(["ian@x", "tom@x"]);
  });

  it("never alerts the person who made the change", () => {
    const r = recipients({ kind: "created", priority: "urgent" }, { ...base, actor: "ian@x" });
    expect(r.push).toEqual(["tom@x"]);
    expect(r.email).toEqual(["tom@x"]);
  });

  it("emails the reporter when it's waiting, so they know when to expect it", () => {
    const r = recipients({ kind: "status", to: "on_hold" }, { ...base, assignee: "tom@x", actor: "tom@x" });
    expect(r.email).toEqual(["rae@x"]);
  });

  it("emails the techs when a reporter says it's still broken", () => {
    const r = recipients({ kind: "status", to: "open" }, { ...base, actor: "rae@x" });
    expect(r.email).toEqual(["tom@x"]);
  });

  it("never emails the recurring schedule", () => {
    const r = recipients({ kind: "status", to: "done" }, { ...base, reportedBy: "scheduled", actor: "tom@x" });
    expect(r.email).toEqual([]);
    expect(r.push).toEqual([]);
  });

  it("tells the assignee", () => {
    const r = recipients({ kind: "assigned", to: "tom@x" }, { ...base, actor: "ian@x" });
    expect(r).toEqual({ push: ["tom@x"], email: ["tom@x"] });
  });

  it("emails the reporter when it's done", () => {
    const r = recipients({ kind: "status", to: "done" }, { ...base, assignee: "tom@x", watchers: ["ian@x"], actor: "tom@x" });
    expect(r.push.sort()).toEqual(["ian@x", "rae@x"]);
    expect(r.email).toEqual(["rae@x"]);
  });

  it("tells the techs when a reporter marks their own job completed or reopens it", () => {
    const done = recipients({ kind: "status", to: "done" }, { ...base, actor: "rae@x" });
    expect(done.push).toEqual(["tom@x"]);
    const reopened = recipients({ kind: "status", to: "open" }, { ...base, assignee: "tom@x", actor: "rae@x" });
    expect(reopened.push).toEqual(["tom@x"]);
  });

  it("sends scheduled jobs to the assignee, else the techs", () => {
    expect(recipients({ kind: "scheduled" }, { ...base, assignee: "ian@x", actor: null }).push).toEqual(["ian@x"]);
    expect(recipients({ kind: "scheduled" }, { ...base, actor: null }).push).toEqual(["tom@x"]);
  });
});
