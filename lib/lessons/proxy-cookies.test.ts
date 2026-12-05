import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// The hub client and the lesson client are told apart by cookieOptions.name.
// Each fake "refreshes" its session on getUser(): it calls setAll with a cookie.
vi.mock("@supabase/ssr", () => ({
  createServerClient: (
    _u: string,
    _k: string,
    opts: {
      cookieOptions?: { name?: string };
      cookies: { setAll: (c: { name: string; value: string; options: object }[]) => void };
    },
  ) => ({
    auth: {
      getUser: async () => {
        const lesson = opts.cookieOptions?.name === "sb-lessons-auth";
        opts.cookies.setAll([
          lesson
            ? { name: "sb-lessons-auth", value: "new-lesson", options: {} }
            : { name: "sb-hub-auth-token", value: "new-hub", options: {} },
        ]);
        return { data: { user: { email: "x@y.test" } } };
      },
    },
  }),
}));
vi.mock("@/lib/hub/sites", () => ({
  caddieIsOn: async () => true,
  isSuperAdmin: async () => false,
  siteIsOn: async () => true,
}));

import { proxy } from "../../proxy";

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://x.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "k";
});

describe("proxy lesson session refresh", () => {
  it("keeps both the hub and the lesson cookies on the response", async () => {
    const res = await proxy(
      new NextRequest("http://localhost/lessons/ledger", {
        headers: { cookie: "sb-lessons-auth=old-lesson; sb-hub-auth-token=old-hub" },
      }),
    );
    expect(res.cookies.get("sb-lessons-auth")?.value).toBe("new-lesson");
    expect(res.cookies.get("sb-hub-auth-token")?.value).toBe("new-hub");
  });

  it("forwards the renewed lesson cookie to the page in the request headers", async () => {
    const res = await proxy(
      new NextRequest("http://localhost/lessons", {
        headers: { cookie: "sb-lessons-auth=old-lesson" },
      }),
    );
    const forwarded = res.headers.get("x-middleware-request-cookie") ?? "";
    expect(forwarded).toContain("sb-lessons-auth=new-lesson");
    expect(forwarded).not.toContain("old-lesson");
  });

  it("does not touch the lesson session off /lessons paths", async () => {
    const res = await proxy(new NextRequest("http://localhost/events"));
    expect(res.cookies.get("sb-lessons-auth")).toBeUndefined();
  });
});
