import { describe, expect, it } from "vitest";
import { cleanNotify, DEFAULT_NOTIFY, matchMails, notifyFrom, resultMails, sampleShootoutEmail, SHOOTOUT_EMAILS, shoFill } from "./email";
import type { Result, Shootout, Team } from "./types";

const s: Shootout = {
  id: "s1",
  slug: "winter",
  name: "Winter Shootout",
  season: "winter",
  seasonLabel: "2026–27",
  format: "",
  flightNames: ["Flight 1"],
  flightSize: 4,
  rounds: [
    { name: "Semifinals", startsOn: "2026-12-01", endsOn: "2026-12-14" },
    { name: "Final", startsOn: "2026-12-15", endsOn: "2027-01-04" },
  ],
  rules: "",
  contact: "Golf Shop (831) 459-9155",
  published: true,
  featured: true,
  updatedAt: null,
};

const team = (seed: number, a: string, b: string, emails = true): Team => ({
  id: `t${seed}`,
  flight: 1,
  seed,
  players: [
    { first: a, last: `${a}son`, email: emails ? `${a.toLowerCase()}@x.com` : null },
    { first: b, last: `${b}son`, email: emails ? `${b.toLowerCase()}@x.com` : null },
  ],
});
const teams = [team(1, "Ann", "Bo"), team(2, "Cy", "Di"), team(3, "Ed", "Flo"), team(4, "Gus", "Hal", false)];
const win = (matchKey: string, winnerId: string, score = "3&2"): Result => ({
  matchKey,
  winnerId,
  kind: "played",
  score,
  playedOn: null,
  note: null,
  decidedAt: null,
});
const url = "https://app.example/shootout";

describe("resultMails", () => {
  it("tells both teams and the team waiting for them", () => {
    // Match 2 (seeds 2 v 3) is already decided; now seed 1 beats seed 4.
    const results = [win("f1-r1-m1", "t2"), win("f1-r1-m0", "t1")];
    const r = resultMails(s, teams, results, "f1-r1-m0", url, DEFAULT_NOTIFY);
    expect(r.kinds).toEqual(["won", "lost", "opponent"]);
    const to = r.mails.map((m) => m.to);
    expect(to).toEqual(["ann@x.com", "bo@x.com", "cy@x.com", "di@x.com"]); // the losers have no addresses
    const won = r.mails[0];
    expect(won.subject).toBe("Winter Shootout 2026–27: you won your Semifinals match");
    expect(won.text).toContain("Ann and Bo, you beat Gus Gusson & Hal Halson 3&2 in the Semifinals.");
    expect(won.text).toContain("Next you play Cy Cyson & Di Dison in the Final. Play it by Mon, Jan 4.");
    expect(r.mails[2].text).toContain("Cy and Di, you'll play Ann Annson & Bo Boson in the Final. Play it by Mon, Jan 4.");
    expect(won.text).not.toContain("cy@x.com"); // contacts only when sharing is on
  });

  it("says who they'll meet when the next opponent isn't known yet, and crowns champions", () => {
    let r = resultMails(s, teams, [win("f1-r1-m0", "t1")], "f1-r1-m0", url, DEFAULT_NOTIFY);
    expect(r.kinds).toEqual(["won", "lost"]);
    expect(r.mails[0].text).toContain("In the Final you'll play the winner of match 2.");
    r = resultMails(s, teams, [win("f1-r1-m0", "t1"), win("f1-r1-m1", "t2"), win("f1-r2-m0", "t1", "1 up")], "f1-r2-m0", url, DEFAULT_NOTIFY);
    expect(r.mails[0].text).toContain("champions of the Winter Shootout 2026–27");
  });

  it("follows the settings: emails off, contacts shared, copies to the shop", () => {
    const n = notifyFrom({
      auto: { lost: false, opponent: false },
      shareContacts: true,
      copyTo: "shop@club.com",
      words: { won: { heading: "Nice, {players}!" } },
    });
    const r = resultMails(s, teams, [win("f1-r1-m1", "t2"), win("f1-r1-m0", "t1")], "f1-r1-m0", url, n);
    expect(r.kinds).toEqual(["won"]);
    expect(r.mails.map((m) => m.to)).toEqual(["ann@x.com", "bo@x.com", "shop@club.com"]);
    expect(r.mails[0].html).toContain("Nice, Ann and Bo!");
    expect(r.mails[0].text).toContain("cy@x.com");
    expect(r.mails[2].subject).toMatch(/^Copy: /);
  });
});

describe("matchMails", () => {
  it("sends each team with a match to play its opponents and deadline", () => {
    const r = matchMails(s, teams, [], url, notifyFrom({ shareContacts: true }), "2026-12-05");
    expect(r.matches).toBe(2);
    const toAnn = r.mails.find((m) => m.to === "ann@x.com")!;
    expect(toAnn.text).toContain("Ann and Bo, you play Gus Gusson & Hal Halson. Play it by Mon, Dec 14.");
    expect(r.mails.some((m) => m.to.startsWith("gus"))).toBe(false);
  });
});

describe("cleanNotify", () => {
  it("keeps only changed words, and refuses bad addresses and long parts", () => {
    const c = cleanNotify({ words: { won: { heading: "Well played", intro: " Great match " } } });
    expect(c.ok && c.value.words).toEqual({ won: { intro: "Great match" } });
    expect(cleanNotify({ copyTo: ["not-an-email"] })).toEqual({ ok: false, error: "“not-an-email” isn't an email address." });
    expect(cleanNotify({ words: { lost: { subject: "x".repeat(121) } } }).ok).toBe(false);
    expect(notifyFrom("junk")).toEqual(DEFAULT_NOTIFY);
  });

  it("fills in and tidies", () => {
    expect(shoFill("{players}, you play {opponents}. {deadline}", { players: "A and B", opponents: "C & D", deadline: "" })).toBe("A and B, you play C & D.");
  });

  it("every email's preview renders with no fill-in left", () => {
    for (const k of SHOOTOUT_EMAILS) {
      const m = sampleShootoutEmail(k, DEFAULT_NOTIFY, url);
      expect(m.subject + m.html).not.toMatch(/\{\w+\}/);
    }
  });
});
