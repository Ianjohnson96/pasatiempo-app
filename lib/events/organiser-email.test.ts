import { describe, expect, it } from "vitest";
import { alertOn, alertRecipients, organiserAlert } from "./organiser-email";
import { parseNotify, parseTheme, withEmailWording } from "./theme";

const slots = [{ id: "s1", date: "2026-12-12", startTime: "18:00", endTime: "", label: "", note: "", capacity: null }];
const reg = {
  name: "Kelly Chan",
  email: "kelly@x.com",
  phone: "831-555-0100",
  partySize: 2,
  guestNames: ["Sam Chan"],
  slotIds: ["s1"],
  players: null,
  status: "confirmed" as const,
};

describe("organiser alerts", () => {
  it("are off unless turned on, and go to the set addresses or else the contact", () => {
    expect(alertOn(undefined, "signup")).toBe(false);
    expect(alertOn({ signup: true }, "signup")).toBe(true);
    expect(alertRecipients({ theme: null, contactEmail: "Pro@Club.com" }, "ian@club.com")).toEqual(["pro@club.com"]);
    expect(alertRecipients({ theme: null, contactEmail: null }, "ian@club.com")).toEqual(["ian@club.com"]);
    expect(alertRecipients({ theme: { preset: "clubhouse", notify: { to: ["a@club.com"] } }, contactEmail: "pro@club.com" }, "x@y.z")).toEqual(["a@club.com"]);
  });

  it("say who, what and how many", () => {
    const m = organiserAlert({ title: "Holiday Dinner", slots: slots as never }, reg, "signup", "https://app.example/admin/events/e1/roster", {
      confirmed: 34,
      capacity: 60,
    });
    expect(m.subject).toBe("Holiday Dinner: Kelly Chan signed up");
    expect(m.text).toContain("Party: 2: Kelly Chan, Sam Chan");
    expect(m.text).toContain("34 of 60 signed up now.");
    expect(m.text).toContain("Phone: 831-555-0100");
    expect(organiserAlert({ title: "Holiday Dinner", slots: [] }, { ...reg, status: "waitlist" }, "signup", "u").subject).toBe(
      "Holiday Dinner: Kelly Chan joined the waitlist",
    );
    expect(organiserAlert({ title: "Holiday Dinner", slots: [] }, reg, "cancel", "u").subject).toBe("Holiday Dinner: Kelly Chan cancelled");
  });

  it("settings are cleaned when the look is read and kept when the email words are saved", () => {
    expect(parseNotify({ signup: true, cancel: "yes", to: "a@club.com, nope, A@club.com" })).toEqual({ signup: true, to: ["a@club.com"] });
    expect(parseNotify({ signup: false })).toBeUndefined();
    expect(parseTheme({ preset: "clubhouse", notify: { change: true } })?.notify).toEqual({ change: true });
    const t = withEmailWording({ preset: "clubhouse", notify: { signup: true } }, { emailSubject: "Hi" });
    expect(t?.notify).toEqual({ signup: true });
    expect(withEmailWording({ preset: "clubhouse", notify: { signup: true } }, {}, {})?.notify).toBeUndefined();
  });
});
