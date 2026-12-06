import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// lib/mail reads the environment on each call, so each test sets its own.
const KEYS = ["RESEND_API_KEY", "MAIL_FROM", "SMTP_HOST", "SMTP_USER", "SMTP_PASS"] as const;
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  vi.unstubAllGlobals();
});

const mail = { to: "pat@pasatiempo.com", subject: "Hi", text: "Hello", html: "<p>Hello</p>" };

describe("sendMail", () => {
  it("says email isn't set up when nothing is configured", async () => {
    const { sendMail, mailConfigured, mailProvider } = await import("./mail");
    expect(mailConfigured()).toBe(false);
    expect(mailProvider()).toBeNull();
    expect(await sendMail(mail)).toBe("Email isn't set up.");
  });

  it("sends through Resend's API with the club's from address when RESEND_API_KEY is set", async () => {
    process.env.RESEND_API_KEY = "re_test";
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { sendMail, mailProvider } = await import("./mail");
    expect(mailProvider()).toBe("resend");
    expect(await sendMail(mail)).toBeNull();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers.Authorization).toBe("Bearer re_test");
    expect(JSON.parse(init.body)).toEqual({ from: "Pasatiempo <noreply@app.pasatiempo.com>", to: ["pat@pasatiempo.com"], subject: "Hi", text: "Hello", html: "<p>Hello</p>" });
  });

  it("uses MAIL_FROM when given", async () => {
    process.env.RESEND_API_KEY = "re_test";
    process.env.MAIL_FROM = "Fix Me <fixme@pasatiempo.com>";
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { sendMail } = await import("./mail");
    await sendMail(mail);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).from).toBe("Fix Me <fixme@pasatiempo.com>");
  });

  it("reports Resend's reason when it refuses", async () => {
    process.env.RESEND_API_KEY = "re_test";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: "The pasatiempo.com domain is not verified." }), { status: 403 })));
    const { sendMail } = await import("./mail");
    expect(await sendMail(mail)).toBe("Resend refused the email (403): The pasatiempo.com domain is not verified.");
  });

  it("needs a from address for SMTP when the user isn't an email address", async () => {
    Object.assign(process.env, { SMTP_HOST: "smtp.resend.com", SMTP_USER: "resend", SMTP_PASS: "x" });
    const { mailConfigured } = await import("./mail");
    expect(mailConfigured()).toBe(false);
    process.env.MAIL_FROM = "Pasatiempo <noreply@app.pasatiempo.com>";
    expect(mailConfigured()).toBe(true);
  });

  describe("Resend's rate limit (2 requests a second)", () => {
    beforeEach(() => {
      vi.resetModules(); // fresh pacing for each test
      vi.useFakeTimers();
      process.env.RESEND_API_KEY = "re_test";
    });
    afterEach(() => vi.useRealTimers());

    it("spaces sends out instead of firing them all at once", async () => {
      const fetchMock = vi.fn().mockImplementation(async () => new Response("{}", { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);
      const { sendMail } = await import("./mail");
      const all = Promise.all([sendMail(mail), sendMail(mail), sendMail(mail)]);
      await vi.advanceTimersByTimeAsync(0);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(600);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(600);
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(await all).toEqual([null, null, null]);
    });

    it("waits and tries again when Resend says too many requests", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response(JSON.stringify({ message: "Too many requests" }), { status: 429, headers: { "retry-after": "1" } }))
        .mockResolvedValueOnce(new Response("{}", { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);
      const { sendMail } = await import("./mail");
      const sent = sendMail(mail);
      await vi.advanceTimersByTimeAsync(5000);
      expect(await sent).toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("gives up after a few tries and says why", async () => {
      vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response(JSON.stringify({ message: "Too many requests" }), { status: 429 })));
      const { sendMail } = await import("./mail");
      const sent = sendMail(mail);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(await sent).toBe("Resend refused the email (429): Too many requests");
    });
  });
});
