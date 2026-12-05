import { describe, expect, it } from "vitest";
import { manageView } from "./manage-view";

describe("manageView", () => {
  it("shows the entry when the link is good", () => {
    expect(manageView("ok", true)).toEqual({ show: "entry", backTo: "event" });
  });
  it("says the entry is inactive, linking to the event, when the event exists", () => {
    expect(manageView("inactive", true)).toEqual({ show: "inactive", backTo: "event" });
  });
  it("says the entry is inactive for a deleted event, linking to /events", () => {
    expect(manageView("inactive", false)).toEqual({ show: "inactive", backTo: "events" });
  });
  it("shows the bad-link message for bad and mismatched links, with no event link when there is no event", () => {
    expect(manageView("bad-link", true)).toEqual({ show: "bad-link", backTo: "event" });
    expect(manageView("mismatch", true)).toEqual({ show: "bad-link", backTo: "event" });
    expect(manageView("bad-link", false)).toEqual({ show: "bad-link", backTo: null });
  });
  it("never shows the entry without an event", () => {
    expect(manageView("ok", false).show).toBe("bad-link");
  });
});
