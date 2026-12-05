import { describe, expect, it } from "vitest";
import { cleanOverrides, copyFor, EDITABLE, EMAILS, fill, unknownFills } from "./email-copy";
import { sampleEmail } from "./email-samples";
import { withDefaults } from "./settings";

describe("copyFor", () => {
  it("uses the admin's words where they changed a part, the default elsewhere", () => {
    const c = copyFor("fixed", { fixed: { heading: "All sorted", intro: "  " } });
    expect(c.heading).toBe("All sorted");
    expect(c.intro).toBe(EMAILS.fixed.defaults.intro);
    expect(c.subject).toBe(EMAILS.fixed.defaults.subject);
  });
});

describe("fill", () => {
  it("swaps fill-ins, keeps unknown ones as typed and tidies empty gaps", () => {
    expect(fill("{reporter} reported this at {time}. {needed}", { reporter: "Kelly", time: "7:10 AM", needed: "" })).toBe("Kelly reported this at 7:10 AM.");
    expect(fill("Hi {reportr}", { reporter: "Kelly" })).toBe("Hi {reportr}");
    expect(fill("Job {number} , done", { number: 1042 })).toBe("Job 1042, done");
  });

  it("flags fill-ins an email doesn't know", () => {
    expect(unknownFills("fixed", "{actor} fixed {title} for {reason}")).toEqual(["reason"]);
    expect(unknownFills("summary", "{date}: {items}")).toEqual([]);
  });
});

describe("cleanOverrides", () => {
  it("keeps only changed parts of emails that go out", () => {
    const r = cleanOverrides({
      fixed: { heading: "All sorted ", subject: EMAILS.fixed.defaults.subject, button: "" },
      created: { heading: "Not sent today" },
      nonsense: { heading: "x" },
      summary: { outro: "Questions? Call the shop at x1234.\r\n" },
    });
    expect(r).toEqual({ ok: true, value: { fixed: { heading: "All sorted" }, summary: { outro: "Questions? Call the shop at x1234." } } });
  });

  it("refuses a subject over two lines or a part that's too long", () => {
    expect(cleanOverrides({ urgent: { subject: "Urgent\nnow" } })).toEqual({ ok: false, error: "Urgent report: the subject has to be one line." });
    expect(cleanOverrides({ fixed: { button: "x".repeat(41) } }).ok).toBe(false);
  });

  it("treats nothing as no changes, and junk as an error", () => {
    expect(cleanOverrides(null)).toEqual({ ok: true, value: {} });
    expect(cleanOverrides("hello").ok).toBe(false);
  });
});

describe("the wording reaches the emails", () => {
  it("every editable email renders with its defaults, with no fill-in left over", () => {
    for (const k of EDITABLE) {
      const m = sampleEmail(k, {}, "https://app.example");
      expect(m.subject).not.toMatch(/\{\w+\}/);
      expect(m.html).not.toMatch(/\{\w+\}/);
    }
  });

  it("an admin's words show up filled in, and are escaped", () => {
    const m = sampleEmail(
      "fixed",
      { fixed: { heading: "Sorted, {actor}!", intro: "<b>{title}</b> is done.", outro: "Thanks for telling us." } },
      "https://app.example",
    );
    expect(m.html).toContain("Sorted, Patrick!");
    expect(m.html).toContain("&lt;b&gt;Ice machine leaking&lt;/b&gt; is done.");
    expect(m.html).toContain("Thanks for telling us.");
    expect(m.text).toContain("Thanks for telling us.");
  });

  it("the summary takes its subject and closing line from the settings", () => {
    const m = sampleEmail(
      "summary",
      { summary: { subject: "Maintenance, {date} ({count})", outro: "Reply to this email with questions." } },
      "https://app.example",
    );
    expect(m.subject).toBe("Maintenance, Sat, Dec 5 (3)");
    expect(m.html).toContain("Reply to this email with questions.");
  });

  it("saving the other settings keeps the email wording, and bad stored wording is dropped", () => {
    expect(withDefaults({ emails: { fixed: { heading: "All sorted" } } }).emails).toEqual({ fixed: { heading: "All sorted" } });
    expect(withDefaults({ emails: "junk" }).emails).toEqual({});
    expect(withDefaults({}).emails).toEqual({});
  });
});

describe("due dates", () => {
  it("a new job has no due date unless an admin sets targets in Settings", () => {
    expect(withDefaults({}).dueDays).toEqual({ urgent: null, high: null, normal: null, low: null });
    expect(withDefaults({ dueDays: { normal: 7 } }).dueDays).toEqual({ urgent: null, high: null, normal: 7, low: null });
  });
});
