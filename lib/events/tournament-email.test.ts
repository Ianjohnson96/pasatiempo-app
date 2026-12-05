import { describe, it, expect } from "vitest";
import { teamEmails } from "./tournament-email";
import type { EventRec, Player } from "./types";

const event = {
  title: "Member-Guest",
  location: "Pasatiempo",
  startsAt: "2026-08-01T15:00:00.000Z",
  endsAt: null,
  customFields: [
    { id: "shirt", label: "Shirt size", type: "short_text", required: false, options: [], scope: "player" },
    { id: "cart", label: "Cart", type: "short_text", required: false, options: [], scope: "team" },
    { id: "empty", label: "Empty", type: "short_text", required: false, options: [], scope: "player" },
  ],
} as unknown as EventRec;

const member: Player = {
  role: "member",
  name: "Mia Member",
  email: "mia@member.test",
  ghin: "1111111",
  answers: { shirt: "M", empty: "", ghost: "x" },
};
const guest: Player = {
  role: "guest",
  name: "Gus Guest",
  email: "gus@guest.test",
  ghin: "2222222",
  answers: { shirt: "L" },
};

describe("teamEmails", () => {
  it("addresses the member then the guest", () => {
    const [a, b] = teamEmails(event, [member, guest], { cart: "Yes" }, "confirmed");
    expect(a.to).toBe("mia@member.test");
    expect(b.to).toBe("gus@guest.test");
    expect(a.subject).toBe("Member-Guest: your team entry");
  });

  it("uses a waitlist subject and status line", () => {
    const [a] = teamEmails(event, [member, guest], {}, "waitlist");
    expect(a.subject).toBe("Member-Guest: you're on the waitlist");
    expect(a.text).toContain("on the waitlist; we'll be in touch");
  });

  it("never leaks the other player's email or GHIN", () => {
    const [a, b] = teamEmails(event, [member, guest], {}, "confirmed");
    for (const s of [a.text, a.html]) {
      expect(s).not.toContain(guest.email);
      expect(s).not.toContain(guest.ghin);
    }
    for (const s of [b.text, b.html]) {
      expect(s).not.toContain(member.email);
      expect(s).not.toContain(member.ghin);
    }
  });

  it("tells the guest who entered them", () => {
    const [a, b] = teamEmails(event, [member, guest], {}, "confirmed");
    expect(b.text).toContain("entered this team for you");
    expect(b.text).toContain("Mia Member entered this team for you.");
    expect(a.text).not.toContain("entered this team for you");
  });

  it("lists own and team answers, skipping empty and unknown", () => {
    const [a, b] = teamEmails(event, [member, guest], { cart: "Yes" }, "confirmed");
    expect(a.text).toContain("Shirt size: M");
    expect(b.text).toContain("Shirt size: L");
    expect(a.text).toContain("Cart: Yes");
    expect(a.text).not.toContain("Empty");
    expect(a.text).not.toContain("ghost");
    expect(a.text).toContain("Team: Mia Member & Gus Guest");
    // ends with the event's contact (the default one, as none is set)
    expect(a.text.trim().endsWith("Questions? Contact Ian Johnson at Ijohnson@pasatiempo.com.")).toBe(true);
  });

  it("escapes names in html", () => {
    const evil = { ...guest, name: "<b>x</b>" };
    const [a] = teamEmails(event, [member, evil], {}, "confirmed");
    expect(a.html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(a.html).not.toContain("<b>x</b>");
  });
});

describe("teamEmails: the event's own words", () => {
  const url = "https://club.test/events/e/member-guest";
  it("adds the thank-you message, the manage link and the event's contact", () => {
    const ev = {
      ...event,
      theme: { preset: "clubhouse", thankYou: "See you on the first tee!" },
      contactName: "Sam",
      contactEmail: "sam@club.test",
    } as unknown as EventRec;
    const [a] = teamEmails(ev, [member, guest], {}, "confirmed", url);
    expect(a.text).toContain("See you on the first tee!");
    expect(a.text).toContain(`To change or withdraw, open ${url} and choose "Manage my registration".`);
    expect(a.text).toContain("Questions? Contact Sam at sam@club.test.");
    expect(a.text).not.toContain("Contact the golf shop");
  });
  it("leaves the message off a waitlist email", () => {
    const ev = { ...event, theme: { preset: "clubhouse", thankYou: "See you!" } } as unknown as EventRec;
    const [a] = teamEmails(ev, [member, guest], {}, "waitlist", url);
    expect(a.text).not.toContain("See you!");
  });
});

describe("teamEmails: custom subject, opening line and sign-off", () => {
  it("replaces the confirmed subject and status line, and signs off", () => {
    const ev = {
      ...event,
      theme: {
        preset: "clubhouse",
        emailSubject: "You're in the 2027 Invitational",
        emailIntro: "Your team is in. Get ready for three great days.",
        emailSignOff: "— The Men's Club",
      },
    } as unknown as EventRec;
    const [a] = teamEmails(ev, [member, guest], {}, "confirmed", null);
    expect(a.subject).toBe("You're in the 2027 Invitational");
    expect(a.text).toContain("Your team is in. Get ready for three great days.");
    expect(a.text).not.toContain("Your team is confirmed.");
    expect(a.text).toContain("— The Men's Club");
    const [w] = teamEmails(ev, [member, guest], {}, "waitlist", null);
    expect(w.subject).toBe("Member-Guest: you're on the waitlist");
  });
});

describe("teamEmails: layout", () => {
  it("puts the status line up top, before the team and answers", () => {
    const [a] = teamEmails(event, [member, guest], { cart: "Yes" }, "confirmed", null);
    expect(a.text.indexOf("Your team is confirmed.")).toBeLessThan(a.text.indexOf("Team: "));
  });
  it("a question ending in '?' gets no extra colon", () => {
    const ev = {
      ...event,
      customFields: [
        { id: "skins", label: "Playing the Skins Game?", type: "short_text", required: false, options: [], scope: "team" },
      ],
    } as unknown as EventRec;
    const [a] = teamEmails(ev, [member, guest], { skins: "Yes" }, "confirmed", null);
    expect(a.text).toContain("Playing the Skins Game? Yes");
  });
});

describe("teamEmails: a foursome", () => {
  const p2: Player = { role: "member", name: "Pat Two", email: "pat@member.test", ghin: "3333333", answers: {} };
  const p4: Player = { role: "guest", name: "Lee Four", email: "lee@guest.test", ghin: "4444444", answers: {} };
  const mails = teamEmails(event, [member, p2, guest, p4], {}, "confirmed");
  it("one email for each of the four players", () => {
    expect(mails.map((m) => m.to)).toEqual(["mia@member.test", "pat@member.test", "gus@guest.test", "lee@guest.test"]);
  });
  it("lists the whole team", () => {
    expect(mails[0].text).toContain("Team: Mia Member, Pat Two, Gus Guest & Lee Four");
  });
  it("everyone but the entering member is told who entered them", () => {
    expect(mails[0].text).not.toContain("entered this team for you");
    expect(mails[1].text).toContain("Mia Member entered this team for you.");
    expect(mails[3].text).toContain("Mia Member entered this team for you.");
  });
  it("each email carries only its own GHIN", () => {
    expect(mails[1].text).toContain("3333333");
    expect(mails[1].text).not.toContain("4444444");
  });
});

describe("teamEmails: the private manage link", () => {
  const p2: Player = { role: "member", name: "Pat Two", email: "pat@member.test", ghin: "3333333", answers: {} };
  it("only the entering member's email carries the manage link", () => {
    const players = [member, p2, guest];
    const mails = teamEmails(event, players, {}, "confirmed", "https://u/manage?t=abc");
    expect(mails[0].html).toContain("https://u/manage?t=abc");
    expect(mails[0].text).toContain("https://u/manage?t=abc");
    for (const m of mails.slice(1)) {
      expect(m.html).not.toContain("manage?t=");
      expect(m.text).not.toContain("manage?t=");
      expect(m.html).toContain(`ask ${players[0].name} or the golf shop`);
      expect(m.text).toContain(`To change or withdraw, ask ${players[0].name} or the golf shop.`);
    }
  });
});
