import { describe, expect, it } from "vitest";
import { trustedOrigin } from "./trusted-origin";

const evil = "https://evil.example";

describe("trustedOrigin", () => {
  it("uses a configured, non-loopback site URL", () => {
    expect(trustedOrigin({ NEXT_PUBLIC_SITE_URL: "https://club.example/", NODE_ENV: "production" }, evil)).toBe(
      "https://club.example",
    );
  });
  it("rejects a loopback site URL in production", () => {
    expect(trustedOrigin({ NEXT_PUBLIC_SITE_URL: "http://localhost:3000", NODE_ENV: "production" }, evil)).toBeNull();
  });
  it("falls back to the Vercel production URL", () => {
    expect(
      trustedOrigin(
        { NEXT_PUBLIC_SITE_URL: "http://localhost:3000", VERCEL_PROJECT_PRODUCTION_URL: "club.vercel.app", NODE_ENV: "production" },
        evil,
      ),
    ).toBe("https://club.vercel.app");
  });
  it("uses the request origin outside production", () => {
    expect(trustedOrigin({ NODE_ENV: "development" }, "http://localhost:3300")).toBe("http://localhost:3300");
  });
  it("returns null in production with nothing trusted, ignoring the request", () => {
    expect(trustedOrigin({ NODE_ENV: "production" }, evil)).toBeNull();
  });
});
